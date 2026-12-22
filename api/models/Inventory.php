<?php
/**
 * Inventory Model — Stock management, reservations, and atomic row locking
 */
require_once __DIR__ . '/../config/database.php';
require_once __DIR__ . '/InventoryMovement.php';

class Inventory {

    /**
     * Expire stale active reservations whose TTL has elapsed (lazy sweep).
     */
    public static function expireStaleReservations(?PDO $db = null): void {
        $db = $db ?? getDB();
        $db->exec("
            UPDATE stock_reservations
            SET status = 'expired', released_at = NOW()
            WHERE status = 'active' AND expires_at <= NOW()
        ");
    }

    /**
     * Fetch active unexpired reservation sums keyed by inventory_id.
     */
    public static function getAllActiveReservedMap(?PDO $db = null): array {
        $db = $db ?? getDB();
        $stmt = $db->query("
            SELECT inventory_id, COALESCE(SUM(qty), 0) AS reserved_qty
            FROM stock_reservations
            WHERE status = 'active' AND expires_at > NOW() AND inventory_id IS NOT NULL
            GROUP BY inventory_id
        ");
        $map = [];
        foreach ($stmt->fetchAll(PDO::FETCH_ASSOC) as $r) {
            $map[(int) $r['inventory_id']] = (int) $r['reserved_qty'];
        }
        return $map;
    }

    /**
     * Fetch active reservation sum for specific inventory IDs (optionally excluding one order).
     */
    public static function getReservedForInventoryIds(PDO $db, array $inventoryIds, ?int $excludeOrderId = null): array {
        $ids = array_values(array_unique(array_map('intval', $inventoryIds)));
        if (empty($ids)) return [];

        $placeholders = implode(',', array_fill(0, count($ids), '?'));
        $sql = "
            SELECT inventory_id, COALESCE(SUM(qty), 0) AS reserved_qty
            FROM stock_reservations
            WHERE inventory_id IN ({$placeholders})
              AND status = 'active'
              AND expires_at > NOW()
        ";
        $params = $ids;
        if ($excludeOrderId !== null) {
            $sql .= " AND order_id != ?";
            $params[] = $excludeOrderId;
        }
        $sql .= " GROUP BY inventory_id";

        $stmt = $db->prepare($sql);
        $stmt->execute($params);
        $map = [];
        foreach ($stmt->fetchAll(PDO::FETCH_ASSOC) as $r) {
            $map[(int) $r['inventory_id']] = (int) $r['reserved_qty'];
        }
        return $map;
    }

    /**
     * Get all inventory rows for a product, ordered by size then color.
     * Includes physical stock, active reserved qty, and available qty.
     */
    public static function getForProduct(int $productId): array {
        $db = getDB();
        self::expireStaleReservations($db);
        $reservedMap = self::getAllActiveReservedMap($db);

        $stmt = $db->prepare("
            SELECT id, product_id, size, color, stock, sku
            FROM product_variant_inventory
            WHERE product_id = :pid
            ORDER BY COALESCE(size,''), COALESCE(color,'')
        ");
        $stmt->execute(['pid' => $productId]);
        $rows = $stmt->fetchAll(PDO::FETCH_ASSOC);
        foreach ($rows as &$r) {
            $r['id']        = (int) $r['id'];
            $r['stock']     = (int) $r['stock'];
            $reserved       = $reservedMap[$r['id']] ?? 0;
            $r['reserved']  = $reserved;
            $r['available'] = max(0, $r['stock'] - $reserved);
        }
        return $rows;
    }

    /**
     * Does this product have any inventory rows configured?
     */
    public static function hasInventory(int $productId): bool {
        $db = getDB();
        $stmt = $db->prepare("SELECT 1 FROM product_variant_inventory WHERE product_id = :pid LIMIT 1");
        $stmt->execute(['pid' => $productId]);
        return (bool) $stmt->fetch();
    }

    /**
     * Strict variant lookup for Bundles (blocks untracked / fallback rows).
     * Returns ['id', 'product_id', 'size', 'color', 'stock'] or null if not configured.
     */
    public static function findExactVariantRow(PDO $db, int $productId, ?string $variantLabel): ?array {
        $pStmt = $db->prepare("SELECT id, variants_json FROM products WHERE id = :id LIMIT 1");
        $pStmt->execute(['id' => $productId]);
        $prod = $pStmt->fetch(PDO::FETCH_ASSOC);
        if (!$prod) return null;

        $variants = !empty($prod['variants_json']) ? json_decode($prod['variants_json'], true) : [];
        $hasSizeVariants = is_array($variants) && count($variants) > 0;
        $normTarget = ($variantLabel !== null && trim($variantLabel) !== '')
            ? strtolower(trim($variantLabel))
            : null;

        // If product has variants, require a matching label in variants_json
        if ($hasSizeVariants) {
            if ($normTarget === null) return null;
            $labelValid = false;
            foreach ($variants as $v) {
                if (isset($v['label']) && strtolower(trim((string) $v['label'])) === $normTarget) {
                    $labelValid = true;
                    break;
                }
            }
            if (!$labelValid) return null;
        } else {
            // Variantless product must match NULL/empty size
            if ($normTarget !== null) return null;
        }

        $stmt = $db->prepare("
            SELECT id, product_id, size, color, stock
            FROM product_variant_inventory
            WHERE product_id = :pid
        ");
        $stmt->execute(['pid' => $productId]);
        $rows = $stmt->fetchAll(PDO::FETCH_ASSOC);

        foreach ($rows as $r) {
            $rs = ($r['size']  !== null && trim($r['size'])  !== '') ? strtolower(trim($r['size']))  : null;
            $rc = ($r['color'] !== null && trim($r['color']) !== '') ? strtolower(trim($r['color'])) : null;
            if ($rs === $normTarget && $rc === null) {
                $r['id']         = (int) $r['id'];
                $r['product_id'] = (int) $r['product_id'];
                $r['stock']      = (int) $r['stock'];
                return $r;
            }
        }
        return null;
    }

    /**
     * Resolve inventory row using standard 4-tier priority cascade.
     */
    public static function resolveRowForSale(PDO $db, int $productId, ?string $size, ?string $color): ?array {
        $size  = ($size  && trim($size)  !== '') ? strtolower(trim($size))  : null;
        $color = ($color && trim($color) !== '') ? strtolower(trim($color)) : null;

        $stmt = $db->prepare("
            SELECT id, product_id, size, color, stock
            FROM product_variant_inventory
            WHERE product_id = :pid
        ");
        $stmt->execute(['pid' => $productId]);
        $rows = $stmt->fetchAll(PDO::FETCH_ASSOC);

        if (empty($rows)) return null;

        $exact = $sizeOnly = $colorOnly = $fallback = null;
        foreach ($rows as $r) {
            $rs = ($r['size']  && trim($r['size'])  !== '') ? strtolower(trim($r['size']))  : null;
            $rc = ($r['color'] && trim($r['color']) !== '') ? strtolower(trim($r['color'])) : null;

            $r['id']         = (int) $r['id'];
            $r['product_id'] = (int) $r['product_id'];
            $r['stock']      = (int) $r['stock'];

            if ($rs === $size && $rc === $color)                  $exact = $r;
            elseif ($rs === $size && $rc === null && $color !== null) $sizeOnly = $r;
            elseif ($rc === $color && $rs === null && $size !== null) $colorOnly = $r;
            elseif ($rs === null && $rc === null)                 $fallback = $r;
        }

        return $exact ?? $sizeOnly ?? $colorOnly ?? $fallback;
    }

    /**
     * Check available stock level (physical stock minus active unexpired reservations).
     * Returns null if no inventory is configured.
     */
    public static function checkStock(int $productId, ?string $size, ?string $color, ?int $excludeOrderId = null): ?int {
        $db = getDB();
        self::expireStaleReservations($db);

        $row = self::resolveRowForSale($db, $productId, $size, $color);
        if (!$row) return null;

        $reservedMap = self::getReservedForInventoryIds($db, [$row['id']], $excludeOrderId);
        $reserved = $reservedMap[$row['id']] ?? 0;
        return max(0, $row['stock'] - $reserved);
    }

    /**
     * Lock inventory rows in deterministic ascending ID order and validate aggregated demand.
     *
     * @param array $aggregatedQtyByInvId  [inventory_id => ['qty' => int, 'label' => string]]
     * @return array Locked inventory state keyed by inventory_id
     */
    public static function lockAndValidateDemand(PDO $db, array $aggregatedQtyByInvId, ?int $excludeOrderId = null): array {
        if (empty($aggregatedQtyByInvId)) return [];

        self::expireStaleReservations($db);

        $invIds = array_keys($aggregatedQtyByInvId);
        sort($invIds, SORT_NUMERIC);

        $placeholders = implode(',', array_fill(0, count($invIds), '?'));
        $stmt = $db->prepare("
            SELECT id, product_id, size, color, stock
            FROM product_variant_inventory
            WHERE id IN ({$placeholders})
            ORDER BY id ASC
            FOR UPDATE
        ");
        $stmt->execute($invIds);
        $lockedRows = [];
        foreach ($stmt->fetchAll(PDO::FETCH_ASSOC) as $r) {
            $r['id']         = (int) $r['id'];
            $r['product_id'] = (int) $r['product_id'];
            $r['stock']      = (int) $r['stock'];
            $lockedRows[$r['id']] = $r;
        }

        $reservedMap = self::getReservedForInventoryIds($db, $invIds, $excludeOrderId);

        foreach ($invIds as $invId) {
            $req   = (int) $aggregatedQtyByInvId[$invId]['qty'];
            $label = $aggregatedQtyByInvId[$invId]['label'];
            if (!isset($lockedRows[$invId])) {
                throw new Exception("\"{$label}\" inventory record is missing.");
            }
            $physical  = $lockedRows[$invId]['stock'];
            $reserved  = $reservedMap[$invId] ?? 0;
            $available = max(0, $physical - $reserved);

            if ($available < $req) {
                if ($available === 0) {
                    throw new Exception("\"{$label}\" is out of stock.");
                }
                throw new Exception("Only {$available} unit(s) of \"{$label}\" available.");
            }
            $lockedRows[$invId]['reserved']  = $reserved;
            $lockedRows[$invId]['available'] = $available;
        }

        return $lockedRows;
    }

    /**
     * Create temporary stock reservations for a pending Razorpay order.
     */
    public static function reserveForOrder(PDO $db, int $orderId, array $aggregatedByInvId, int $ttlMinutes = 15): void {
        if (empty($aggregatedByInvId)) return;

        $stmt = $db->prepare("
            INSERT INTO stock_reservations (order_id, inventory_id, product_id, variant_key, qty, status, expires_at)
            VALUES (:order_id, :inventory_id, :product_id, :variant_key, :qty, 'active', DATE_ADD(NOW(), INTERVAL :ttl MINUTE))
            ON DUPLICATE KEY UPDATE
                qty = VALUES(qty),
                status = 'active',
                expires_at = VALUES(expires_at),
                released_at = NULL
        ");

        foreach ($aggregatedByInvId as $invId => $info) {
            $stmt->bindValue(':order_id',     $orderId, PDO::PARAM_INT);
            $stmt->bindValue(':inventory_id', (int) $invId, PDO::PARAM_INT);
            $stmt->bindValue(':product_id',   (int) $info['product_id'], PDO::PARAM_INT);
            $stmt->bindValue(':variant_key',  strtolower(trim((string) ($info['variant_label'] ?? ''))));
            $stmt->bindValue(':qty',          (int) $info['qty'], PDO::PARAM_INT);
            $stmt->bindValue(':ttl',          $ttlMinutes, PDO::PARAM_INT);
            $stmt->execute();
        }
    }

    /**
     * Release active reservations for an order (cancelled/failed payment).
     */
    public static function releaseOrderReservations(PDO $db, int $orderId, string $newStatus = 'released'): void {
        $allowed = ['released', 'expired', 'consumed'];
        if (!in_array($newStatus, $allowed, true)) $newStatus = 'released';

        $stmt = $db->prepare("
            UPDATE stock_reservations
            SET status = :st, released_at = NOW()
            WHERE order_id = :oid AND status = 'active'
        ");
        $stmt->execute(['st' => $newStatus, 'oid' => $orderId]);
    }

    /**
     * Atomically deduct locked inventory rows per deduction entry and log movements.
     *
     * @param array $deductions List of ['inventory_id', 'product_id', 'variant_label', 'qty', 'movement_type', 'bundle_id']
     */
    public static function deductLockedWithLedger(PDO $db, int $orderId, array $deductions, array &$lockedRows): void {
        $upd = $db->prepare("
            UPDATE product_variant_inventory
            SET stock = stock - :qty, updated_at = CURRENT_TIMESTAMP
            WHERE id = :id AND stock >= :min_qty
        ");

        foreach ($deductions as $d) {
            $invId = (int) $d['inventory_id'];
            $qty   = (int) $d['qty'];
            if ($qty <= 0 || !isset($lockedRows[$invId])) continue;

            $before = (int) $lockedRows[$invId]['stock'];
            $upd->execute(['qty' => $qty, 'min_qty' => $qty, 'id' => $invId]);
            if ($upd->rowCount() !== 1) {
                throw new Exception('Concurrent stock change detected. Please try again.');
            }
            $after = $before - $qty;
            $lockedRows[$invId]['stock'] = $after;

            InventoryMovement::record($db, [
                'product_id'    => $d['product_id'],
                'variant_label' => $d['variant_label'] ?? null,
                'qty_delta'     => -$qty,
                'stock_before'  => $before,
                'stock_after'   => $after,
                'movement_type' => $d['movement_type'],
                'order_id'      => $orderId,
                'bundle_id'     => $d['bundle_id'] ?? null,
                'reason'        => $d['reason'] ?? null,
            ]);
        }
    }

    /**
     * Bulk-save inventory rows for a product without wiping row IDs unnecessarily.
     * Diffs existing vs submitted rows inside a transaction and logs movements.
     */
    public static function upsertBulk(int $productId, array $rows, ?int $adminId = null): void {
        if (empty($rows)) return;

        $db = getDB();
        $db->beginTransaction();
        try {
            self::expireStaleReservations($db);

            $existStmt = $db->prepare("
                SELECT id, size, color, stock, sku
                FROM product_variant_inventory
                WHERE product_id = :pid
                ORDER BY id ASC
                FOR UPDATE
            ");
            $existStmt->execute(['pid' => $productId]);
            $existingRows = $existStmt->fetchAll(PDO::FETCH_ASSOC);

            $existingByKey = [];
            foreach ($existingRows as $er) {
                $k = self::normKey($er['size'], $er['color']);
                $existingByKey[$k] = $er;
            }

            $incomingByKey = [];
            foreach ($rows as $row) {
                $size  = (!isset($row['size'])  || trim((string)$row['size'])  === '') ? null : trim((string)$row['size']);
                $color = (!isset($row['color']) || trim((string)$row['color']) === '') ? null : trim((string)$row['color']);
                $stock = max(0, (int) ($row['stock'] ?? 0));
                $sku   = !empty($row['sku']) ? trim($row['sku']) : null;
                $k     = self::normKey($size, $color);
                $incomingByKey[$k] = ['size' => $size, 'color' => $color, 'stock' => $stock, 'sku' => $sku];
            }

            $updStmt = $db->prepare("
                UPDATE product_variant_inventory
                SET size = :size, color = :color, stock = :stock, sku = :sku, updated_at = CURRENT_TIMESTAMP
                WHERE id = :id
            ");
            $insStmt = $db->prepare("
                INSERT INTO product_variant_inventory (product_id, size, color, stock, sku)
                VALUES (:pid, :size, :color, :stock, :sku)
            ");

            // Update existing or insert new
            foreach ($incomingByKey as $k => $inc) {
                if (isset($existingByKey[$k])) {
                    $ex = $existingByKey[$k];
                    $oldStock = (int) $ex['stock'];
                    $newStock = (int) $inc['stock'];
                    $updStmt->execute([
                        'size'  => $inc['size'],
                        'color' => $inc['color'],
                        'stock' => $newStock,
                        'sku'   => $inc['sku'],
                        'id'    => (int) $ex['id'],
                    ]);
                    if ($newStock !== $oldStock) {
                        $delta = $newStock - $oldStock;
                        InventoryMovement::record($db, [
                            'product_id'    => $productId,
                            'variant_label' => $inc['size'],
                            'qty_delta'     => $delta,
                            'stock_before'  => $oldStock,
                            'stock_after'   => $newStock,
                            'movement_type' => $delta > 0 ? 'manual_increase' : 'manual_decrease',
                            'admin_id'      => $adminId,
                            'reason'        => 'Admin inventory update',
                        ]);
                    }
                } else {
                    $insStmt->execute([
                        'pid'   => $productId,
                        'size'  => $inc['size'],
                        'color' => $inc['color'],
                        'stock' => $inc['stock'],
                        'sku'   => $inc['sku'],
                    ]);
                    if ($inc['stock'] > 0) {
                        InventoryMovement::record($db, [
                            'product_id'    => $productId,
                            'variant_label' => $inc['size'],
                            'qty_delta'     => $inc['stock'],
                            'stock_before'  => 0,
                            'stock_after'   => $inc['stock'],
                            'movement_type' => 'manual_increase',
                            'admin_id'      => $adminId,
                            'reason'        => 'Initial variant stock added',
                        ]);
                    }
                }
            }

            // Delete removed rows only if not locked by active reservations or active bundle_items
            $resCheck = $db->prepare("SELECT 1 FROM stock_reservations WHERE inventory_id = :inv_id AND status = 'active' AND expires_at > NOW() LIMIT 1");
            $bunCheck = $db->prepare("SELECT b.name FROM bundle_items bi JOIN bundles b ON b.id = bi.bundle_id WHERE bi.product_id = :pid AND bi.variant_key = :vk LIMIT 1");
            $delStmt  = $db->prepare("DELETE FROM product_variant_inventory WHERE id = :id");

            foreach ($existingByKey as $k => $ex) {
                if (isset($incomingByKey[$k])) continue;
                $invId = (int) $ex['id'];
                $vk    = strtolower(trim((string) ($ex['size'] ?? '')));

                $resCheck->execute(['inv_id' => $invId]);
                if ($resCheck->fetchColumn()) {
                    throw new Exception('Cannot remove variant inventory with active checkout reservations.');
                }
                $bunCheck->execute(['pid' => $productId, 'vk' => $vk]);
                if ($bName = $bunCheck->fetchColumn()) {
                    throw new Exception("Cannot remove inventory for variant used by Combo Pack: {$bName}.");
                }

                $oldStock = (int) $ex['stock'];
                $delStmt->execute(['id' => $invId]);
                if ($oldStock > 0) {
                    InventoryMovement::record($db, [
                        'product_id'    => $productId,
                        'variant_label' => $ex['size'],
                        'qty_delta'     => -$oldStock,
                        'stock_before'  => $oldStock,
                        'stock_after'   => 0,
                        'movement_type' => 'correction',
                        'admin_id'      => $adminId,
                        'reason'        => 'Variant row removed in inventory editor',
                    ]);
                }
            }

            $db->commit();
        } catch (\Throwable $e) {
            $db->rollBack();
            throw $e;
        }
    }

    /**
     * Increment stock safely (locks target row and records movement when $meta provided).
     */
    public static function increment(int $productId, ?string $size, ?string $color, int $qty, ?array $ledgerMeta = null, ?PDO $externalDb = null): void {
        if ($qty <= 0) return;
        $db = $externalDb ?? getDB();
        $row = self::resolveRowForSale($db, $productId, $size, $color);
        if (!$row) return;

        $lockStmt = $db->prepare("SELECT id, stock, size FROM product_variant_inventory WHERE id = :id FOR UPDATE");
        $lockStmt->execute(['id' => $row['id']]);
        $locked = $lockStmt->fetch(PDO::FETCH_ASSOC);
        if (!$locked) return;

        $before = (int) $locked['stock'];
        $after  = $before + $qty;

        $db->prepare("
            UPDATE product_variant_inventory
            SET stock = stock + :qty, updated_at = CURRENT_TIMESTAMP
            WHERE id = :id
        ")->execute(['qty' => $qty, 'id' => $locked['id']]);

        if ($ledgerMeta !== null) {
            InventoryMovement::record($db, [
                'product_id'    => $productId,
                'variant_label' => $locked['size'] ?? $size,
                'qty_delta'     => $qty,
                'stock_before'  => $before,
                'stock_after'   => $after,
                'movement_type' => $ledgerMeta['movement_type'] ?? 'cancel_restore',
                'order_id'      => $ledgerMeta['order_id'] ?? null,
                'bundle_id'     => $ledgerMeta['bundle_id'] ?? null,
                'return_id'     => $ledgerMeta['return_id'] ?? null,
                'admin_id'      => $ledgerMeta['admin_id'] ?? null,
                'reason'        => $ledgerMeta['reason'] ?? null,
            ]);
        }
    }

    /**
     * Decrement stock safely — locks target row and verifies rowCount() === 1.
     */
    public static function decrement(int $productId, ?string $size, ?string $color, int $qty, ?array $ledgerMeta = null, ?PDO $externalDb = null): bool {
        if ($qty <= 0) return true;
        $db = $externalDb ?? getDB();
        $row = self::resolveRowForSale($db, $productId, $size, $color);
        if (!$row) return true; // No inventory configured = skip

        $lockStmt = $db->prepare("SELECT id, stock, size FROM product_variant_inventory WHERE id = :id FOR UPDATE");
        $lockStmt->execute(['id' => $row['id']]);
        $locked = $lockStmt->fetch(PDO::FETCH_ASSOC);
        if (!$locked) return true;

        $before = (int) $locked['stock'];
        if ($before < $qty) return false;

        $upd = $db->prepare("
            UPDATE product_variant_inventory
            SET stock = stock - :qty, updated_at = CURRENT_TIMESTAMP
            WHERE id = :id AND stock >= :min_qty
        ");
        $ok = $upd->execute(['qty' => $qty, 'min_qty' => $qty, 'id' => $locked['id']]);
        if (!$ok || $upd->rowCount() !== 1) return false;

        if ($ledgerMeta !== null) {
            InventoryMovement::record($db, [
                'product_id'    => $productId,
                'variant_label' => $locked['size'] ?? $size,
                'qty_delta'     => -$qty,
                'stock_before'  => $before,
                'stock_after'   => $before - $qty,
                'movement_type' => $ledgerMeta['movement_type'] ?? 'sale',
                'order_id'      => $ledgerMeta['order_id'] ?? null,
                'bundle_id'     => $ledgerMeta['bundle_id'] ?? null,
                'admin_id'      => $ledgerMeta['admin_id'] ?? null,
                'reason'        => $ledgerMeta['reason'] ?? null,
            ]);
        }

        return true;
    }

    /**
     * Get stock summary per product (reflecting active reservations).
     */
    public static function getAllStockSummary(int $lowThreshold = 10): array {
        $db = getDB();
        self::expireStaleReservations($db);
        $reservedMap = self::getAllActiveReservedMap($db);

        $stmt = $db->query("SELECT id, product_id, stock FROM product_variant_inventory");
        $result = [];
        foreach ($stmt->fetchAll(PDO::FETCH_ASSOC) as $r) {
            $pid       = (int) $r['product_id'];
            $available = max(0, (int) $r['stock'] - ($reservedMap[(int) $r['id']] ?? 0));
            if (!isset($result[$pid])) {
                $result[$pid] = ['total_stock' => 0, 'oos_count' => 0, 'low_count' => 0];
            }
            $result[$pid]['total_stock'] += $available;
            if ($available === 0) {
                $result[$pid]['oos_count']++;
            } elseif ($available <= $lowThreshold) {
                $result[$pid]['low_count']++;
            }
        }
        return $result;
    }

    /**
     * Fetch all available inventory rows per product (physical stock minus active reservations).
     */
    public static function getAllInventoryRows(): array {
        $db = getDB();
        self::expireStaleReservations($db);
        $reservedMap = self::getAllActiveReservedMap($db);

        $stmt = $db->query("
            SELECT id, product_id, size, color, stock
            FROM product_variant_inventory
            ORDER BY product_id, COALESCE(size,''), COALESCE(color,'')
        ");
        $rows = $stmt->fetchAll(PDO::FETCH_ASSOC);
        $result = [];
        foreach ($rows as $r) {
            $pid       = (int) $r['product_id'];
            $available = max(0, (int) $r['stock'] - ($reservedMap[(int) $r['id']] ?? 0));
            $result[$pid][] = [
                'size'  => $r['size']  !== null && $r['size']  !== '' ? $r['size']  : null,
                'color' => $r['color'] !== null && $r['color'] !== '' ? $r['color'] : null,
                'stock' => $available,
            ];
        }
        return $result;
    }

    private static function normKey(?string $size, ?string $color): string {
        $s = ($size  !== null && trim($size)  !== '') ? strtolower(trim($size))  : '';
        $c = ($color !== null && trim($color) !== '') ? strtolower(trim($color)) : '';
        return $s . '|' . $c;
    }
}
