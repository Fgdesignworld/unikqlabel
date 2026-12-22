<?php
/**
 * Bundle Model — Fixed Product Bundles / Combo Packs with derived component availability
 */

require_once __DIR__ . '/../config/database.php';
require_once __DIR__ . '/Inventory.php';
require_once __DIR__ . '/Brand.php';

class Bundle {

    public static function getActive(array $filters = []): array {
        $db = getDB();
        $hasBrand = Brand::hasColumnOn('bundles');
        $where  = ["bundles.status = 'active'"];
        $params = [];

        if (!empty($filters['category'])) {
            $where[] = 'bundles.category = :category';
            $params[':category'] = $filters['category'];
        }
        if ($hasBrand && !empty($filters['brand'])) {
            $where[] = "br.slug = :brand_slug AND br.status = 'active'";
            $params[':brand_slug'] = $filters['brand'];
        }
        if ($hasBrand && !empty($filters['brand_id'])) {
            $where[] = 'bundles.brand_id = :brand_id';
            $params[':brand_id'] = (int) $filters['brand_id'];
        }
        if (!empty($filters['bestseller'])) {
            $where[] = 'bundles.bestseller = 1';
        }

        $sql = $hasBrand
            ? 'SELECT bundles.*, br.name AS brand_name, br.slug AS brand_slug FROM bundles LEFT JOIN brands br ON br.id = bundles.brand_id WHERE ' . implode(' AND ', $where) . ' ORDER BY bundles.sort_order ASC, bundles.id DESC'
            : 'SELECT bundles.*, NULL AS brand_name, NULL AS brand_slug FROM bundles WHERE ' . implode(' AND ', $where) . ' ORDER BY bundles.sort_order ASC, bundles.id DESC';
        $stmt = $db->prepare($sql);
        $stmt->execute($params);
        $rows = $stmt->fetchAll(PDO::FETCH_ASSOC);

        return self::hydrateBundles($db, $rows);
    }

    public static function getAll(): array {
        $db = getDB();
        $sql = Brand::hasColumnOn('bundles')
            ? 'SELECT bundles.*, br.name AS brand_name, br.slug AS brand_slug FROM bundles LEFT JOIN brands br ON br.id = bundles.brand_id ORDER BY bundles.sort_order ASC, bundles.id DESC'
            : 'SELECT bundles.*, NULL AS brand_name, NULL AS brand_slug FROM bundles ORDER BY bundles.sort_order ASC, bundles.id DESC';
        $rows = $db->query($sql)->fetchAll(PDO::FETCH_ASSOC);
        return self::hydrateBundles($db, $rows);
    }

    public static function findById(int $id): ?array {
        $db = getDB();
        $sql = Brand::hasColumnOn('bundles')
            ? 'SELECT bundles.*, br.name AS brand_name, br.slug AS brand_slug FROM bundles LEFT JOIN brands br ON br.id = bundles.brand_id WHERE bundles.id = :id LIMIT 1'
            : 'SELECT bundles.*, NULL AS brand_name, NULL AS brand_slug FROM bundles WHERE bundles.id = :id LIMIT 1';
        $stmt = $db->prepare($sql);
        $stmt->execute(['id' => $id]);
        $row = $stmt->fetch(PDO::FETCH_ASSOC);
        if (!$row) return null;
        $hydrated = self::hydrateBundles($db, [$row]);
        return $hydrated[0] ?? null;
    }

    public static function findBySlug(string $slug, bool $activeOnly = true): ?array {
        $db = getDB();
        $hasBrand = Brand::hasColumnOn('bundles');
        $select = $hasBrand
            ? 'SELECT bundles.*, br.name AS brand_name, br.slug AS brand_slug FROM bundles LEFT JOIN brands br ON br.id = bundles.brand_id'
            : 'SELECT bundles.*, NULL AS brand_name, NULL AS brand_slug FROM bundles';
        $sql = $activeOnly
            ? "{$select} WHERE bundles.slug = :slug AND bundles.status = 'active' LIMIT 1"
            : "{$select} WHERE bundles.slug = :slug LIMIT 1";
        $stmt = $db->prepare($sql);
        $stmt->execute(['slug' => $slug]);
        $row = $stmt->fetch(PDO::FETCH_ASSOC);
        if (!$row) return null;
        $hydrated = self::hydrateBundles($db, [$row]);
        return $hydrated[0] ?? null;
    }

    /**
     * Validate and normalize bundle component items.
     * Blocks untracked inventory components and duplicate component/variant rows.
     */
    public static function validateAndNormalizeItems(PDO $db, array $rawItems): array {
        if (empty($rawItems)) {
            throw new InvalidArgumentException('At least one component product is required.');
        }

        $normalized = [];
        $seenKeys   = [];

        $pStmt = $db->prepare('SELECT id, name, status, variants_json FROM products WHERE id = :id LIMIT 1');

        foreach ($rawItems as $idx => $item) {
            $pid = isset($item['product_id']) ? (int) $item['product_id'] : 0;
            $qty = isset($item['quantity_required']) ? (int) $item['quantity_required'] : 0;
            $vLabel = isset($item['variant_label']) && trim((string) $item['variant_label']) !== ''
                ? trim((string) $item['variant_label'])
                : null;

            if ($pid <= 0) {
                throw new InvalidArgumentException('Invalid component product.');
            }
            if ($qty < 1) {
                throw new InvalidArgumentException('Component quantity_required must be at least 1.');
            }

            $pStmt->execute(['id' => $pid]);
            $prod = $pStmt->fetch(PDO::FETCH_ASSOC);
            if (!$prod) {
                throw new InvalidArgumentException("Component product #{$pid} was not found.");
            }
            if ($prod['status'] !== 'active') {
                throw new InvalidArgumentException("Component product '{$prod['name']}' is inactive and cannot be added.");
            }

            // Canonicalize label casing from variants_json when present
            $variants = !empty($prod['variants_json']) ? json_decode($prod['variants_json'], true) : [];
            if (is_array($variants) && count($variants) > 0) {
                if ($vLabel === null) {
                    throw new InvalidArgumentException("Select a variant for '{$prod['name']}'.");
                }
                $matchedLabel = null;
                foreach ($variants as $v) {
                    if (isset($v['label']) && strtolower(trim((string) $v['label'])) === strtolower($vLabel)) {
                        $matchedLabel = trim((string) $v['label']);
                        break;
                    }
                }
                if ($matchedLabel === null) {
                    throw new InvalidArgumentException("Variant '{$vLabel}' does not exist on '{$prod['name']}'.");
                }
                $vLabel = $matchedLabel;
            } else {
                $vLabel = null;
            }

            $dupKey = $pid . '|' . strtolower((string) ($vLabel ?? ''));
            if (isset($seenKeys[$dupKey])) {
                $labelDisp = $vLabel ? "{$prod['name']} ({$vLabel})" : $prod['name'];
                throw new InvalidArgumentException("Duplicate component '{$labelDisp}' in bundle. Increase quantity instead.");
            }
            $seenKeys[$dupKey] = true;

            // Mandatory: block untracked inventory components
            $invRow = Inventory::findExactVariantRow($db, $pid, $vLabel);
            if (!$invRow) {
                $labelDisp = $vLabel ? "{$prod['name']} ({$vLabel})" : $prod['name'];
                throw new InvalidArgumentException(
                    "'{$labelDisp}' has no configured inventory. Set stock in Inventory Management before adding it to a Combo Pack."
                );
            }

            $normalized[] = [
                'product_id'        => $pid,
                'variant_label'     => $vLabel,
                'quantity_required' => $qty,
                'display_order'     => isset($item['display_order']) ? (int) $item['display_order'] : $idx,
            ];
        }

        return $normalized;
    }

    public static function create(array $data): int {
        $db = getDB();
        $items = self::validateAndNormalizeItems($db, $data['items'] ?? []);

        $slug = !empty($data['slug'])
            ? self::createSlug((string) $data['slug'])
            : self::createSlug((string) $data['name']);
        $slug = self::uniqueSlug($db, $slug);

        $hasBrand = Brand::hasColumnOn('bundles');
        $db->beginTransaction();
        try {
            $sql = $hasBrand
                ? "INSERT INTO bundles
                    (name, slug, description, category, brand_id, bundle_price, offer_price, allow_coupons,
                     image, gallery_images, bestseller, status, meta_title, meta_description, sort_order)
                   VALUES
                    (:name, :slug, :description, :category, :brand_id, :bundle_price, :offer_price, :allow_coupons,
                     :image, :gallery_images, :bestseller, :status, :meta_title, :meta_description, :sort_order)"
                : "INSERT INTO bundles
                    (name, slug, description, category, bundle_price, offer_price, allow_coupons,
                     image, gallery_images, bestseller, status, meta_title, meta_description, sort_order)
                   VALUES
                    (:name, :slug, :description, :category, :bundle_price, :offer_price, :allow_coupons,
                     :image, :gallery_images, :bestseller, :status, :meta_title, :meta_description, :sort_order)";
            $stmt = $db->prepare($sql);
            $params = [
                'name'             => trim((string) $data['name']),
                'slug'             => $slug,
                'description'      => $data['description'] ?? null,
                'category'         => !empty($data['category']) ? trim((string) $data['category']) : 'home-wellness',
                'bundle_price'     => (float) $data['bundle_price'],
                'offer_price'      => isset($data['offer_price']) && $data['offer_price'] !== '' && $data['offer_price'] !== null
                    ? (float) $data['offer_price']
                    : null,
                'allow_coupons'    => !empty($data['allow_coupons']) ? 1 : 0,
                'image'            => $data['image'] ?? null,
                'gallery_images'   => isset($data['gallery_images']) && is_array($data['gallery_images'])
                    ? json_encode($data['gallery_images'])
                    : null,
                'bestseller'       => !empty($data['bestseller']) ? 1 : 0,
                'status'           => in_array($data['status'] ?? '', ['active', 'inactive'], true) ? $data['status'] : 'active',
                'meta_title'       => $data['meta_title'] ?? null,
                'meta_description' => $data['meta_description'] ?? null,
                'sort_order'       => (int) ($data['sort_order'] ?? 0),
            ];
            if ($hasBrand) {
                $params['brand_id'] = isset($data['brand_id']) && $data['brand_id'] !== null && $data['brand_id'] !== '' ? (int) $data['brand_id'] : null;
            }
            $stmt->execute($params);

            $bundleId = (int) $db->lastInsertId();
            self::insertItems($db, $bundleId, $items);

            $db->commit();
            return $bundleId;
        } catch (\Throwable $e) {
            $db->rollBack();
            throw $e;
        }
    }

    public static function update(int $id, array $data): bool {
        $db = getDB();
        $existing = self::findById($id);
        if (!$existing) return false;

        $items = array_key_exists('items', $data)
            ? self::validateAndNormalizeItems($db, $data['items'] ?? [])
            : null;

        $db->beginTransaction();
        try {
            $fields = [];
            $params = ['id' => $id];

            $scalarFields = [
                'name', 'description', 'category', 'bundle_price', 'offer_price',
                'image', 'meta_title', 'meta_description', 'sort_order'
            ];
            if (Brand::hasColumnOn('bundles')) {
                $scalarFields[] = 'brand_id';
            }
            foreach ($scalarFields as $f) {
                if (array_key_exists($f, $data)) {
                    $val = $data[$f];
                    if ($f === 'brand_id') $val = ($val !== '' && $val !== null) ? (int) $val : null;
                    elseif ($f === 'bundle_price') $val = (float) $val;
                    elseif ($f === 'offer_price') $val = ($val !== '' && $val !== null) ? (float) $val : null;
                    elseif ($f === 'sort_order') $val = (int) $val;
                    elseif ($f === 'name') $val = trim((string) $val);
                    $fields[] = "`{$f}` = :{$f}";
                    $params[$f] = $val;
                }
            }
            if (array_key_exists('slug', $data) && trim((string) $data['slug']) !== '') {
                $fields[] = '`slug` = :slug';
                $params['slug'] = self::uniqueSlug($db, self::createSlug((string) $data['slug']), $id);
            }
            if (array_key_exists('allow_coupons', $data)) {
                $fields[] = '`allow_coupons` = :allow_coupons';
                $params['allow_coupons'] = !empty($data['allow_coupons']) ? 1 : 0;
            }
            if (array_key_exists('bestseller', $data)) {
                $fields[] = '`bestseller` = :bestseller';
                $params['bestseller'] = !empty($data['bestseller']) ? 1 : 0;
            }
            if (array_key_exists('status', $data) && in_array($data['status'], ['active', 'inactive'], true)) {
                $fields[] = '`status` = :status';
                $params['status'] = $data['status'];
            }
            if (array_key_exists('gallery_images', $data)) {
                $fields[] = '`gallery_images` = :gallery_images';
                $params['gallery_images'] = is_array($data['gallery_images']) ? json_encode($data['gallery_images']) : null;
            }

            if (!empty($fields)) {
                $db->prepare('UPDATE bundles SET ' . implode(', ', $fields) . ' WHERE id = :id')->execute($params);
            }

            if ($items !== null) {
                $db->prepare('DELETE FROM bundle_items WHERE bundle_id = :bid')->execute(['bid' => $id]);
                self::insertItems($db, $id, $items);
            }

            $db->commit();
            return true;
        } catch (\Throwable $e) {
            $db->rollBack();
            throw $e;
        }
    }

    public static function toggleStatus(int $id): ?string {
        $db = getDB();
        $stmt = $db->prepare('SELECT status FROM bundles WHERE id = :id LIMIT 1');
        $stmt->execute(['id' => $id]);
        $cur = $stmt->fetchColumn();
        if ($cur === false) return null;

        $next = $cur === 'active' ? 'inactive' : 'active';
        $db->prepare('UPDATE bundles SET status = :st WHERE id = :id')->execute(['st' => $next, 'id' => $id]);
        return $next;
    }

    public static function delete(int $id): bool {
        $db = getDB();
        $stmt = $db->prepare('DELETE FROM bundles WHERE id = :id');
        return $stmt->execute(['id' => $id]);
    }

    /**
     * Explicit safe replacement workflow for a component's variant label.
     */
    public static function replaceComponentVariant(
        int $bundleId,
        int $productId,
        ?string $oldVariantLabel,
        ?string $newVariantLabel
    ): bool {
        $db = getDB();
        $oldKey = strtolower(trim((string) ($oldVariantLabel ?? '')));
        $newTrim = ($newVariantLabel !== null && trim($newVariantLabel) !== '') ? trim($newVariantLabel) : null;

        $invRow = Inventory::findExactVariantRow($db, $productId, $newTrim);
        if (!$invRow) {
            throw new InvalidArgumentException('Replacement variant does not exist or has no configured inventory.');
        }

        // Fetch canonical label from product
        $pStmt = $db->prepare('SELECT variants_json FROM products WHERE id = :id LIMIT 1');
        $pStmt->execute(['id' => $productId]);
        $vj = json_decode($pStmt->fetchColumn() ?: '[]', true);
        if (is_array($vj) && $newTrim !== null) {
            foreach ($vj as $v) {
                if (isset($v['label']) && strtolower(trim((string) $v['label'])) === strtolower($newTrim)) {
                    $newTrim = trim((string) $v['label']);
                    break;
                }
            }
        }

        $newKey = strtolower((string) ($newTrim ?? ''));
        if ($newKey === $oldKey) return true;

        $db->beginTransaction();
        try {
            $dupStmt = $db->prepare('SELECT 1 FROM bundle_items WHERE bundle_id = :bid AND product_id = :pid AND variant_key = :vk LIMIT 1');
            $dupStmt->execute(['bid' => $bundleId, 'pid' => $productId, 'vk' => $newKey]);
            if ($dupStmt->fetchColumn()) {
                throw new InvalidArgumentException('The replacement variant is already present in this Combo Pack.');
            }

            $upd = $db->prepare('
                UPDATE bundle_items
                SET variant_label = :new_label
                WHERE bundle_id = :bid AND product_id = :pid AND variant_key = :old_key
            ');
            $upd->execute([
                'new_label' => $newTrim,
                'bid'       => $bundleId,
                'pid'       => $productId,
                'old_key'   => $oldKey,
            ]);
            if ($upd->rowCount() === 0) {
                throw new InvalidArgumentException('Matching component variant was not found in this Combo Pack.');
            }

            $db->commit();
            return true;
        } catch (\Throwable $e) {
            $db->rollBack();
            throw $e;
        }
    }

    /**
     * Resolve effective individual selling price for a product + variant.
     */
    public static function resolveProductVariantUnitPrice(array $productRow, ?string $variantLabel): array {
        $basePrice     = (float) $productRow['price'];
        $discountPrice = isset($productRow['discount_price']) && $productRow['discount_price'] !== null
            ? (float) $productRow['discount_price']
            : null;

        $effectiveBase = $basePrice;
        if ($variantLabel !== null && !empty($productRow['variants_json'])) {
            $variants = is_string($productRow['variants_json'])
                ? json_decode($productRow['variants_json'], true)
                : $productRow['variants_json'];
            if (is_array($variants)) {
                $target = strtolower(trim($variantLabel));
                foreach ($variants as $v) {
                    if (isset($v['label']) && strtolower(trim((string) $v['label'])) === $target && isset($v['price']) && (float) $v['price'] > 0) {
                        $effectiveBase = (float) $v['price'];
                        break;
                    }
                }
            }
        }

        $unitPrice = $effectiveBase;
        if ($discountPrice !== null && $discountPrice > 0 && $discountPrice < $basePrice) {
            $pct = ($basePrice - $discountPrice) / $basePrice;
            $unitPrice = ($effectiveBase === $basePrice)
                ? round($discountPrice, 2)
                : round($effectiveBase * (1 - $pct), 2);
        }

        return [
            'base_price' => $effectiveBase,
            'unit_price' => $unitPrice,
        ];
    }

    /**
     * Hydrate bundles with components, savings, and live derived availability.
     */
    private static function hydrateBundles(PDO $db, array $bundles): array {
        if (empty($bundles)) return [];

        Inventory::expireStaleReservations($db);
        $reservedMap = Inventory::getAllActiveReservedMap($db);

        $bundleIds = array_map(fn($b) => (int) $b['id'], $bundles);
        $bPlace    = implode(',', array_fill(0, count($bundleIds), '?'));

        $itemStmt = $db->prepare("
            SELECT bi.*,
                   p.name AS product_name,
                   p.slug AS product_slug,
                   p.price AS product_price,
                   p.discount_price AS product_discount_price,
                   p.variants_json AS product_variants_json,
                   p.image AS product_image,
                   p.status AS product_status
            FROM bundle_items bi
            JOIN products p ON p.id = bi.product_id
            WHERE bi.bundle_id IN ({$bPlace})
            ORDER BY bi.bundle_id ASC, bi.display_order ASC, bi.id ASC
        ");
        $itemStmt->execute($bundleIds);
        $allItems = $itemStmt->fetchAll(PDO::FETCH_ASSOC);

        // Fetch inventory rows for all involved product IDs
        $prodIds = array_values(array_unique(array_map(fn($it) => (int) $it['product_id'], $allItems)));
        $invByProd = [];
        if (!empty($prodIds)) {
            $pPlace = implode(',', array_fill(0, count($prodIds), '?'));
            $invStmt = $db->prepare("
                SELECT id, product_id, size, color, stock
                FROM product_variant_inventory
                WHERE product_id IN ({$pPlace})
            ");
            $invStmt->execute($prodIds);
            foreach ($invStmt->fetchAll(PDO::FETCH_ASSOC) as $r) {
                $pid = (int) $r['product_id'];
                $invByProd[$pid][] = $r;
            }
        }

        $itemsByBundle = [];
        foreach ($allItems as $it) {
            $bid = (int) $it['bundle_id'];
            $pid = (int) $it['product_id'];
            $qtyReq = max(1, (int) $it['quantity_required']);
            $vKey   = $it['variant_key']; // already lowercase trimmed

            // Match exact variant inventory row (never fall back to NULL size for varianted products)
            $matchedInv = null;
            foreach ($invByProd[$pid] ?? [] as $ir) {
                $rs = ($ir['size']  !== null && trim($ir['size'])  !== '') ? strtolower(trim($ir['size']))  : '';
                $rc = ($ir['color'] !== null && trim($ir['color']) !== '') ? strtolower(trim($ir['color'])) : '';
                if ($rs === $vKey && $rc === '') {
                    $matchedInv = $ir;
                    break;
                }
            }

            $physical  = $matchedInv ? (int) $matchedInv['stock'] : 0;
            $reserved  = $matchedInv ? ($reservedMap[(int) $matchedInv['id']] ?? 0) : 0;
            $available = $matchedInv ? max(0, $physical - $reserved) : 0;
            $isTrackable = ($matchedInv !== null && $it['product_status'] === 'active');

            $pricing = self::resolveProductVariantUnitPrice([
                'price'          => $it['product_price'],
                'discount_price' => $it['product_discount_price'],
                'variants_json'  => $it['product_variants_json'],
            ], $it['variant_label']);

            $itemsByBundle[$bid][] = [
                'id'                => (int) $it['id'],
                'bundle_id'         => $bid,
                'product_id'        => $pid,
                'product_name'      => $it['product_name'],
                'product_slug'      => $it['product_slug'],
                'product_image'     => $it['product_image'],
                'product_status'    => $it['product_status'],
                'variant_label'     => $it['variant_label'],
                'quantity_required' => $qtyReq,
                'display_order'     => (int) $it['display_order'],
                'unit_price'        => $pricing['unit_price'],
                'base_price'        => $pricing['base_price'],
                'line_total'        => round($pricing['unit_price'] * $qtyReq, 2),
                'has_inventory'     => $matchedInv !== null,
                'inventory_id'      => $matchedInv ? (int) $matchedInv['id'] : null,
                'physical_stock'    => $physical,
                'reserved_stock'    => $reserved,
                'available_stock'   => $available,
                'possible_bundles'  => $isTrackable ? (int) floor($available / $qtyReq) : 0,
            ];
        }

        foreach ($bundles as &$b) {
            $bid = (int) $b['id'];
            $bItems = $itemsByBundle[$bid] ?? [];

            $combinedPrice = 0.0;
            $minBundles = empty($bItems) ? 0 : PHP_INT_MAX;
            $hasMissingInventory = false;
            $hasInactiveProduct  = false;

            foreach ($bItems as $bi) {
                $combinedPrice += $bi['line_total'];
                if (!$bi['has_inventory']) $hasMissingInventory = true;
                if ($bi['product_status'] !== 'active') $hasInactiveProduct = true;
                $minBundles = min($minBundles, $bi['possible_bundles']);
            }
            if ($minBundles === PHP_INT_MAX) $minBundles = 0;

            $bundlePrice = (float) $b['bundle_price'];
            $offerPrice  = isset($b['offer_price']) && $b['offer_price'] !== null ? (float) $b['offer_price'] : null;
            $effectivePrice = ($offerPrice !== null && $offerPrice > 0 && $offerPrice < $bundlePrice)
                ? $offerPrice
                : $bundlePrice;

            $comparePrice   = $combinedPrice > $effectivePrice ? round($combinedPrice, 2) : $bundlePrice;
            $savings        = max(0.0, round($combinedPrice - $effectivePrice, 2));
            $savingsPercent = $combinedPrice > 0 ? (int) round(($savings / $combinedPrice) * 100) : 0;

            $b['id']               = $bid;
            $b['brand_id']         = isset($b['brand_id']) && $b['brand_id'] !== null ? (int) $b['brand_id'] : null;
            $b['brand_name']       = $b['brand_name'] ?? null;
            $b['brand_slug']       = $b['brand_slug'] ?? null;
            $b['bundle_price']     = $bundlePrice;
            $b['offer_price']      = $offerPrice;
            $b['effective_price']  = $effectivePrice;
            $b['combined_price']   = round($combinedPrice, 2);
            $b['compare_price']    = $comparePrice;
            $b['savings']          = $savings;
            $b['savings_percent']  = $savingsPercent;
            $b['allow_coupons']    = (bool) $b['allow_coupons'];
            $b['bestseller']       = (bool) $b['bestseller'];
            $b['sort_order']       = (int) $b['sort_order'];
            $b['gallery_images']   = !empty($b['gallery_images']) ? json_decode($b['gallery_images'], true) : [];
            $b['items']            = $bItems;
            $b['available_stock']  = ($hasMissingInventory || $hasInactiveProduct) ? 0 : $minBundles;
            $b['has_missing_inventory'] = $hasMissingInventory;
            $b['has_inactive_product']  = $hasInactiveProduct;
        }
        unset($b);

        return $bundles;
    }

    private static function insertItems(PDO $db, int $bundleId, array $items): void {
        $stmt = $db->prepare("
            INSERT INTO bundle_items (bundle_id, product_id, variant_label, quantity_required, display_order)
            VALUES (:bid, :pid, :vlabel, :qty, :ord)
        ");
        foreach ($items as $it) {
            $stmt->execute([
                'bid'    => $bundleId,
                'pid'    => $it['product_id'],
                'vlabel' => $it['variant_label'],
                'qty'    => $it['quantity_required'],
                'ord'    => $it['display_order'],
            ]);
        }
    }

    public static function createSlug(string $name): string {
        $slug = strtolower(trim($name));
        $slug = preg_replace('/[^a-z0-9-]/', '-', $slug);
        $slug = preg_replace('/-+/', '-', $slug);
        return trim($slug, '-') ?: 'combo-pack';
    }

    private static function uniqueSlug(PDO $db, string $base, int $excludeId = 0): string {
        $slug = $base;
        $i = 1;
        while (true) {
            $stmt = $db->prepare('SELECT id FROM bundles WHERE slug = :slug AND id != :ex LIMIT 1');
            $stmt->execute(['slug' => $slug, 'ex' => $excludeId]);
            if (!$stmt->fetchColumn()) break;
            $slug = $base . '-' . $i;
            $i++;
        }
        return $slug;
    }
}
