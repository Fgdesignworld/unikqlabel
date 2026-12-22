<?php
/**
 * Order Model — Transaction-safe Checkout, Reservations, Cancellations, Partial Returns & Analytics
 */

require_once __DIR__ . '/../config/database.php';
require_once __DIR__ . '/../models/Notification.php';
require_once __DIR__ . '/../models/DeliveryRule.php';
require_once __DIR__ . '/../models/Coupon.php';
require_once __DIR__ . '/../models/Inventory.php';
require_once __DIR__ . '/../models/InventoryMovement.php';
require_once __DIR__ . '/../models/Bundle.php';

class Order {

    /**
     * Generate a collision-resistant invoice number inside a transaction.
     */
    public static function generateUniqueInvoiceNumber(PDO $db): string {
        $stmt = $db->prepare('SELECT 1 FROM orders WHERE invoice_number = :inv LIMIT 1');
        for ($i = 0; $i < 12; $i++) {
            $candidate = 'KK-' . strtoupper(bin2hex(random_bytes(3)));
            $stmt->execute(['inv' => $candidate]);
            if (!$stmt->fetchColumn()) {
                return $candidate;
            }
        }
        return 'KK-' . strtoupper(bin2hex(random_bytes(4)));
    }

    /**
     * Resolve cart items server-side (individual products + bundles) and aggregate inventory demand.
     * Supports both frontend cart_items shape and normalized internal shape.
     *
     * @return array{
     *   items: array,
     *   aggregated_demand: array,
     *   deductions: array,
     *   subtotal: float,
     *   eligible_subtotal: float
     * }
     */
    public static function resolveCartItemsAndDemands(PDO $db, array $rawItems, bool $checkInventoryPresence = true): array {
        if (empty($rawItems)) {
            throw new InvalidArgumentException('Cart must contain at least one item.');
        }

        $resolvedItems     = [];
        $aggregatedDemand  = [];
        $deductions        = [];
        $subtotal          = 0.0;
        $eligibleSubtotal  = 0.0;

        $pStmt = $db->prepare(
            "SELECT id, name, slug, weight, price, discount_price, variants_json, image, status
             FROM products WHERE id = :id LIMIT 1"
        );

        foreach ($rawItems as $raw) {
            $qty = isset($raw['qty']) ? (int) $raw['qty'] : (int) ($raw['quantity'] ?? 0);
            if ($qty < 1) {
                throw new InvalidArgumentException('Item quantity must be at least 1.');
            }

            $itemType = (isset($raw['item_type']) && $raw['item_type'] === 'bundle') || !empty($raw['bundle_id'])
                ? 'bundle'
                : 'product';

            if ($itemType === 'bundle') {
                $bundleId = (int) ($raw['bundle_id'] ?? 0);
                if ($bundleId <= 0) {
                    throw new InvalidArgumentException('Invalid bundle reference.');
                }

                $bundle = Bundle::findById($bundleId);
                if (!$bundle || $bundle['status'] !== 'active') {
                    throw new InvalidArgumentException('Selected Combo Pack is unavailable or inactive.');
                }
                if (!empty($bundle['has_missing_inventory']) || !empty($bundle['has_inactive_product']) || empty($bundle['items'])) {
                    throw new InvalidArgumentException("Combo Pack \"{$bundle['name']}\" has unavailable or untracked components.");
                }

                $unitPrice     = (float) $bundle['effective_price'];
                $combinedPrice = (float) $bundle['combined_price'];
                $originalPrice = $combinedPrice > $unitPrice ? $combinedPrice : null;
                $discountPct   = ($originalPrice && $originalPrice > 0)
                    ? round((($originalPrice - $unitPrice) / $originalPrice) * 100, 2)
                    : null;

                $componentsSnapshot = [];
                foreach ($bundle['items'] as $comp) {
                    $pid     = (int) $comp['product_id'];
                    $vLabel  = $comp['variant_label'];
                    $reqPer  = (int) $comp['quantity_required'];
                    $totQty  = $reqPer * $qty;

                    $invRow = Inventory::findExactVariantRow($db, $pid, $vLabel);
                    if (!$invRow) {
                        $cDisp = $vLabel ? "{$comp['product_name']} ({$vLabel})" : $comp['product_name'];
                        throw new InvalidArgumentException("Component \"{$cDisp}\" in Combo Pack \"{$bundle['name']}\" has no configured inventory.");
                    }

                    $invId = (int) $invRow['id'];
                    $cLabel = $vLabel
                        ? "{$comp['product_name']} ({$vLabel})"
                        : $comp['product_name'];

                    if (!isset($aggregatedDemand[$invId])) {
                        $aggregatedDemand[$invId] = [
                            'qty'           => 0,
                            'label'         => $cLabel,
                            'product_id'    => $pid,
                            'variant_label' => $vLabel,
                        ];
                    }
                    $aggregatedDemand[$invId]['qty'] += $totQty;

                    $deductions[] = [
                        'inventory_id'  => $invId,
                        'product_id'    => $pid,
                        'variant_label' => $vLabel,
                        'qty'           => $totQty,
                        'movement_type' => 'bundle_sale',
                        'bundle_id'     => $bundleId,
                        'reason'        => "Combo Pack: {$bundle['name']}",
                    ];

                    $componentsSnapshot[] = [
                        'bundle_id'      => $bundleId,
                        'product_id'     => $pid,
                        'product_name'   => $comp['product_name'],
                        'variant_label'  => $vLabel,
                        'qty_per_bundle' => $reqPer,
                        'total_qty'      => $totQty,
                        'unit_price'     => (float) $comp['unit_price'],
                    ];
                }

                $lineTotal = round($unitPrice * $qty, 2);
                $subtotal += $lineTotal;
                if (!empty($bundle['allow_coupons'])) {
                    $eligibleSubtotal += $lineTotal;
                }

                $resolvedItems[] = [
                    'item_type'         => 'bundle',
                    'bundle_id'         => $bundleId,
                    'product_id'        => null,
                    'product_name'      => $bundle['name'],
                    'weight'            => count($bundle['items']) . ' items',
                    'size_label'        => 'Combo Pack',
                    'color_name'        => null,
                    'image_url'         => $bundle['image'] ?? ($raw['image'] ?? $raw['image_url'] ?? null),
                    'qty'               => $qty,
                    'price'             => $unitPrice,
                    'original_price'    => $originalPrice,
                    'discount_percent'  => $discountPct,
                    'allow_coupons'     => !empty($bundle['allow_coupons']),
                    'bundle_components' => $componentsSnapshot,
                ];
            } else {
                // Individual product
                $pid       = !empty($raw['product_id']) ? (int) $raw['product_id'] : null;
                $sizeLabel = isset($raw['size_label'])
                    ? (trim((string) $raw['size_label']) ?: null)
                    : (isset($raw['size']) && trim((string) $raw['size']) !== '' ? trim((string) $raw['size']) : null);
                $colorName = isset($raw['color_name'])
                    ? (trim((string) $raw['color_name']) ?: null)
                    : (isset($raw['color']) && trim((string) $raw['color']) !== '' ? trim((string) $raw['color']) : null);

                $productName   = trim((string) ($raw['product_name'] ?? $raw['name'] ?? ''));
                $weight        = trim((string) ($raw['weight'] ?? ''));
                $imageUrl      = isset($raw['image_url'])
                    ? trim((string) $raw['image_url'])
                    : (isset($raw['image']) ? trim((string) $raw['image']) : null);
                $unitPrice     = isset($raw['price']) ? (float) $raw['price'] : 0.0;
                $originalPrice = isset($raw['original_price'])
                    ? (float) $raw['original_price']
                    : (isset($raw['originalPrice']) ? (float) $raw['originalPrice'] : null);
                $discountPct   = isset($raw['discount_percent'])
                    ? (float) $raw['discount_percent']
                    : (isset($raw['discountPercent']) ? (float) $raw['discountPercent'] : null);

                if ($pid) {
                    $pStmt->execute(['id' => $pid]);
                    $prod = $pStmt->fetch(PDO::FETCH_ASSOC);
                    if (!$prod) {
                        throw new InvalidArgumentException("Product #{$pid} was not found.");
                    }
                    if ($prod['status'] !== 'active') {
                        throw new InvalidArgumentException("\"{$prod['name']}\" is currently unavailable.");
                    }

                    $productName = $prod['name'];
                    if ($weight === '' && !empty($prod['weight'])) {
                        $weight = (string) $prod['weight'];
                    }
                    if (empty($imageUrl) && !empty($prod['image'])) {
                        $imageUrl = (string) $prod['image'];
                    }

                    // Server-authoritative unit price
                    $pricing = Bundle::resolveProductVariantUnitPrice($prod, $sizeLabel);
                    $unitPrice = (float) $pricing['unit_price'];
                    $effectiveBase = (float) $pricing['base_price'];
                    if ($unitPrice < $effectiveBase) {
                        $originalPrice = $effectiveBase;
                        $discountPct   = round((($effectiveBase - $unitPrice) / $effectiveBase) * 100, 2);
                    } else {
                        $originalPrice = null;
                        $discountPct   = null;
                    }

                    if ($checkInventoryPresence && Inventory::hasInventory($pid)) {
                        $invRow = Inventory::resolveRowForSale($db, $pid, $sizeLabel, $colorName);
                        if ($invRow) {
                            $invId   = (int) $invRow['id'];
                            $variant = trim(implode(' / ', array_filter([$sizeLabel ?? '', $colorName ?? ''])));
                            $label   = $variant ? "{$productName} ({$variant})" : $productName;

                            if (!isset($aggregatedDemand[$invId])) {
                                $aggregatedDemand[$invId] = [
                                    'qty'           => 0,
                                    'label'         => $label,
                                    'product_id'    => $pid,
                                    'variant_label' => $invRow['size'] ?? $sizeLabel,
                                ];
                            }
                            $aggregatedDemand[$invId]['qty'] += $qty;

                            $deductions[] = [
                                'inventory_id'  => $invId,
                                'product_id'    => $pid,
                                'variant_label' => $invRow['size'] ?? $sizeLabel,
                                'qty'           => $qty,
                                'movement_type' => 'sale',
                                'bundle_id'     => null,
                                'reason'        => null,
                            ];
                        }
                    }
                } elseif ($unitPrice <= 0 || $productName === '') {
                    throw new InvalidArgumentException('Each item must have a valid product name and price.');
                }

                $lineTotal = round($unitPrice * $qty, 2);
                $subtotal += $lineTotal;
                $eligibleSubtotal += $lineTotal;

                $resolvedItems[] = [
                    'item_type'         => 'product',
                    'bundle_id'         => null,
                    'product_id'        => $pid,
                    'product_name'      => $productName,
                    'weight'            => $weight,
                    'size_label'        => $sizeLabel,
                    'color_name'        => $colorName,
                    'image_url'         => $imageUrl ?: null,
                    'qty'               => $qty,
                    'price'             => $unitPrice,
                    'original_price'    => $originalPrice,
                    'discount_percent'  => $discountPct,
                    'allow_coupons'     => true,
                    'bundle_components' => [],
                ];
            }
        }

        return [
            'items'             => $resolvedItems,
            'aggregated_demand' => $aggregatedDemand,
            'deductions'        => $deductions,
            'subtotal'          => round($subtotal, 2),
            'eligible_subtotal' => round($eligibleSubtotal, 2),
        ];
    }

    /**
     * Insert order_items + order_bundle_items snapshots for resolved items.
     */
    private static function insertOrderItemsAndSnapshots(PDO $db, int $orderId, array $resolvedItems): void {
        $itemStmt = $db->prepare("
            INSERT INTO order_items
                (order_id, item_type, bundle_id, product_id, product_name, weight,
                 size_label, color_name, image_url, qty, price, original_price, discount_percent, total)
            VALUES
                (:order_id, :item_type, :bundle_id, :product_id, :product_name, :weight,
                 :size_label, :color_name, :image_url, :qty, :price, :original_price, :discount_percent, :total)
        ");

        $compStmt = $db->prepare("
            INSERT INTO order_bundle_items
                (order_item_id, order_id, bundle_id, product_id, product_name, variant_label,
                 qty_per_bundle, total_qty, unit_price)
            VALUES
                (:order_item_id, :order_id, :bundle_id, :product_id, :product_name, :variant_label,
                 :qty_per_bundle, :total_qty, :unit_price)
        ");

        foreach ($resolvedItems as $item) {
            $sizeLabel = isset($item['size_label']) && $item['size_label'] !== ''
                ? htmlspecialchars((string) $item['size_label'], ENT_QUOTES, 'UTF-8') : null;
            $colorName = isset($item['color_name']) && $item['color_name'] !== ''
                ? htmlspecialchars((string) $item['color_name'], ENT_QUOTES, 'UTF-8') : null;
            $imageUrl  = isset($item['image_url']) && $item['image_url'] !== ''
                ? filter_var((string) $item['image_url'], FILTER_SANITIZE_URL) : null;

            $itemStmt->execute([
                'order_id'         => $orderId,
                'item_type'        => $item['item_type'],
                'bundle_id'        => $item['bundle_id'],
                'product_id'       => $item['product_id'],
                'product_name'     => htmlspecialchars((string) $item['product_name'], ENT_QUOTES, 'UTF-8'),
                'weight'           => htmlspecialchars((string) ($item['weight'] ?? ''), ENT_QUOTES, 'UTF-8'),
                'size_label'       => $sizeLabel,
                'color_name'       => $colorName,
                'image_url'        => $imageUrl,
                'qty'              => (int) $item['qty'],
                'price'            => (float) $item['price'],
                'original_price'   => isset($item['original_price']) && $item['original_price'] > $item['price']
                                        ? (float) $item['original_price'] : null,
                'discount_percent' => isset($item['discount_percent']) && $item['discount_percent'] > 0
                                        ? (float) $item['discount_percent'] : null,
                'total'            => round((float) $item['price'] * (int) $item['qty'], 2),
            ]);

            $orderItemId = (int) $db->lastInsertId();

            if ($item['item_type'] === 'bundle' && !empty($item['bundle_components'])) {
                foreach ($item['bundle_components'] as $comp) {
                    $compStmt->execute([
                        'order_item_id'  => $orderItemId,
                        'order_id'       => $orderId,
                        'bundle_id'      => $comp['bundle_id'],
                        'product_id'     => $comp['product_id'],
                        'product_name'   => htmlspecialchars((string) $comp['product_name'], ENT_QUOTES, 'UTF-8'),
                        'variant_label'  => $comp['variant_label'] !== null
                            ? htmlspecialchars((string) $comp['variant_label'], ENT_QUOTES, 'UTF-8') : null,
                        'qty_per_bundle' => (int) $comp['qty_per_bundle'],
                        'total_qty'      => (int) $comp['total_qty'],
                        'unit_price'     => (float) $comp['unit_price'],
                    ]);
                }
            }
        }
    }

    /**
     * Create an immediate order (Pay Later / Scan UPI QR / legacy COD) with atomic stock deduction.
     */
    public static function create(array $orderData, array $items, ?float $proposedDelivery = null, ?string $couponCode = null, float $proposedDiscount = 0): array {
        $db = getDB();

        try {
            $db->beginTransaction();

            $invoiceNumber = self::generateUniqueInvoiceNumber($db);

            // Resolve items, prices, coupon eligibility, and aggregated demand server-side
            $resolved         = self::resolveCartItemsAndDemands($db, $items, true);
            $resolvedItems    = $resolved['items'];
            $aggregatedDemand = $resolved['aggregated_demand'];
            $deductions       = $resolved['deductions'];
            $subtotal         = $resolved['subtotal'];
            $eligibleSubtotal = $resolved['eligible_subtotal'];

            // Lock inventory rows deterministically and validate aggregated demand
            $lockedRows = Inventory::lockAndValidateDemand($db, $aggregatedDemand);

            $activeRule = DeliveryRule::getActive();
            $delivery   = self::calculateDelivery($subtotal, $activeRule);

            // Re-validate coupon strictly against eligible subtotal
            $discountAmount    = 0.0;
            $appliedCouponCode = null;

            if (!empty($couponCode)) {
                if ($eligibleSubtotal <= 0) {
                    throw new Exception('Coupons cannot be applied to Combo Packs in your cart.');
                }
                $coupon = Coupon::findByCode($couponCode);
                if (!$coupon) {
                    throw new Exception('Invalid coupon code.');
                }
                $validation = Coupon::validate($coupon, $eligibleSubtotal);
                if (!$validation['valid']) {
                    throw new Exception($validation['message']);
                }
                $discountAmount    = $validation['discount_amount'];
                $appliedCouponCode = strtoupper(trim($couponCode));
            }

            $total = round(max(0, $subtotal + $delivery - $discountAmount), 2);

            // Optional payment method (preserve DB default 'cod' if omitted)
            $allowedPm = ['cod', 'pay_later', 'upi_qr', 'upi', 'gpay', 'phonepay', 'card', 'netbanking', 'other'];
            $paymentMethod = isset($orderData['payment_method']) && in_array($orderData['payment_method'], $allowedPm, true)
                ? $orderData['payment_method']
                : null;

            if ($paymentMethod !== null) {
                $stmt = $db->prepare("
                    INSERT INTO orders
                        (invoice_number, customer_name, phone, address, city, pincode, notes,
                         subtotal, delivery, discount_amount, coupon_code, total, payment_method, stock_deducted)
                    VALUES
                        (:invoice, :name, :phone, :address, :city, :pincode, :notes,
                         :subtotal, :delivery, :discount_amount, :coupon_code, :total, :payment_method, 1)
                ");
                $params = [
                    'invoice'         => $invoiceNumber,
                    'name'            => htmlspecialchars($orderData['customer_name'], ENT_QUOTES, 'UTF-8'),
                    'phone'           => htmlspecialchars($orderData['phone'], ENT_QUOTES, 'UTF-8'),
                    'address'         => htmlspecialchars($orderData['address'], ENT_QUOTES, 'UTF-8'),
                    'city'            => htmlspecialchars($orderData['city'], ENT_QUOTES, 'UTF-8'),
                    'pincode'         => htmlspecialchars($orderData['pincode'], ENT_QUOTES, 'UTF-8'),
                    'notes'           => htmlspecialchars($orderData['notes'] ?? '', ENT_QUOTES, 'UTF-8'),
                    'subtotal'        => $subtotal,
                    'delivery'        => $delivery,
                    'discount_amount' => $discountAmount,
                    'coupon_code'     => $appliedCouponCode,
                    'total'           => $total,
                    'payment_method'  => $paymentMethod,
                ];
            } else {
                $stmt = $db->prepare("
                    INSERT INTO orders
                        (invoice_number, customer_name, phone, address, city, pincode, notes,
                         subtotal, delivery, discount_amount, coupon_code, total, stock_deducted)
                    VALUES
                        (:invoice, :name, :phone, :address, :city, :pincode, :notes,
                         :subtotal, :delivery, :discount_amount, :coupon_code, :total, 1)
                ");
                $params = [
                    'invoice'         => $invoiceNumber,
                    'name'            => htmlspecialchars($orderData['customer_name'], ENT_QUOTES, 'UTF-8'),
                    'phone'           => htmlspecialchars($orderData['phone'], ENT_QUOTES, 'UTF-8'),
                    'address'         => htmlspecialchars($orderData['address'], ENT_QUOTES, 'UTF-8'),
                    'city'            => htmlspecialchars($orderData['city'], ENT_QUOTES, 'UTF-8'),
                    'pincode'         => htmlspecialchars($orderData['pincode'], ENT_QUOTES, 'UTF-8'),
                    'notes'           => htmlspecialchars($orderData['notes'] ?? '', ENT_QUOTES, 'UTF-8'),
                    'subtotal'        => $subtotal,
                    'delivery'        => $delivery,
                    'discount_amount' => $discountAmount,
                    'coupon_code'     => $appliedCouponCode,
                    'total'           => $total,
                ];
            }

            $stmt->execute($params);
            $orderId = (int) $db->lastInsertId();

            self::insertOrderItemsAndSnapshots($db, $orderId, $resolvedItems);

            // Deduct stock atomically inside transaction with central ledger audit entries
            Inventory::deductLockedWithLedger($db, $orderId, $deductions, $lockedRows);

            $db->commit();

            if ($appliedCouponCode) {
                try {
                    Coupon::incrementUsage($appliedCouponCode);
                } catch (Exception $ce) {
                    error_log('Coupon usage increment failed: ' . $ce->getMessage());
                }
            }

            try {
                $customerName = htmlspecialchars($orderData['customer_name'], ENT_QUOTES, 'UTF-8');
                Notification::create(
                    'new_order',
                    $orderId,
                    "New order #{$invoiceNumber} from {$customerName} — ₹{$total}"
                );
            } catch (Exception $ne) {
                error_log('Notification creation failed: ' . $ne->getMessage());
            }

            return [
                'id'              => $orderId,
                'invoice_number'  => $invoiceNumber,
                'subtotal'        => $subtotal,
                'delivery'        => $delivery,
                'discount_amount' => $discountAmount,
                'coupon_code'     => $appliedCouponCode,
                'total'           => $total,
            ];

        } catch (Exception $e) {
            if ($db->inTransaction()) {
                $db->rollBack();
            }
            throw $e;
        }
    }

    /**
     * Calculate delivery fee based on subtotal and delivery rule
     */
    private static function calculateDelivery(float $subtotal, ?array $rule): float {
        if (!$rule || !$rule['is_active']) {
            return 0;
        }

        if ($rule['min_order_amount'] > 0 && $subtotal < $rule['min_order_amount']) {
            return 0;
        }

        if ($rule['free_delivery_above'] > 0 && $subtotal >= $rule['free_delivery_above']) {
            return 0;
        }

        return (float) $rule['delivery_fee'];
    }

    /**
     * Get all orders (admin) with optional filter, search, status, payment, trash, and pagination
     */
    public static function getAll(string $filter = 'all', int $page = 1, int $perPage = 15, array $opts = []): array {
        $db = getDB();

        $conditions = [];
        $params     = [];

        $trash = !empty($opts['trash']);
        $conditions[] = $trash ? "deleted_at IS NOT NULL" : "deleted_at IS NULL";

        if (!empty($opts['date_from']) && !empty($opts['date_to'])) {
            $conditions[] = "DATE(created_at) BETWEEN :date_from AND :date_to";
            $params[':date_from'] = $opts['date_from'];
            $params[':date_to']   = $opts['date_to'];
        } else {
            switch ($filter) {
                case 'today':
                    $conditions[] = "DATE(created_at) = CURDATE()";
                    break;
                case 'week':
                    $conditions[] = "created_at >= DATE_SUB(CURDATE(), INTERVAL 7 DAY)";
                    break;
                case 'month':
                    $conditions[] = "created_at >= DATE_SUB(CURDATE(), INTERVAL 30 DAY)";
                    break;
            }
        }

        $validStatuses = ['pending', 'confirmed', 'processing', 'shipped', 'delivered', 'cancelled'];
        if (!empty($opts['status']) && in_array($opts['status'], $validStatuses)) {
            $conditions[] = "status = :status";
            $params[':status'] = $opts['status'];
        }

        if (!empty($opts['payment_method'])) {
            $conditions[] = "payment_method = :payment_method";
            $params[':payment_method'] = $opts['payment_method'];
        }

        if (!empty($opts['search'])) {
            $conditions[] = "(customer_name LIKE :search OR phone LIKE :search OR invoice_number LIKE :search)";
            $params[':search'] = '%' . $opts['search'] . '%';
        }

        $where  = $conditions ? "WHERE " . implode(' AND ', $conditions) : "";
        $offset = ($page - 1) * $perPage;

        $countStmt = $db->prepare("SELECT COUNT(*) FROM orders {$where}");
        $countStmt->execute($params);
        $total = (int) $countStmt->fetchColumn();

        $stmt = $db->prepare(
            "SELECT * FROM orders {$where} ORDER BY created_at DESC LIMIT :limit OFFSET :offset"
        );
        foreach ($params as $key => $val) {
            $stmt->bindValue($key, $val);
        }
        $stmt->bindValue(':limit', $perPage, PDO::PARAM_INT);
        $stmt->bindValue(':offset', $offset, PDO::PARAM_INT);
        $stmt->execute();

        return [
            'orders'    => $stmt->fetchAll(PDO::FETCH_ASSOC),
            'total'     => $total,
            'page'      => $page,
            'per_page'  => $perPage,
            'last_page' => max(1, (int) ceil($total / $perPage)),
        ];
    }

    /**
     * Attach bundle component snapshots onto an array of order_items rows.
     */
    private static function attachBundleComponents(PDO $db, int $orderId, array &$items): void {
        if (empty($items)) return;

        $compStmt = $db->prepare("
            SELECT id, order_item_id, bundle_id, product_id, product_name, variant_label,
                   qty_per_bundle, total_qty, unit_price, returned_qty, restocked_qty, cancel_restored_qty
            FROM order_bundle_items
            WHERE order_id = :oid
            ORDER BY id ASC
        ");
        $compStmt->execute(['oid' => $orderId]);
        $byItem = [];
        foreach ($compStmt->fetchAll(PDO::FETCH_ASSOC) as $c) {
            $oidItem = (int) $c['order_item_id'];
            $c['id']                  = (int)   $c['id'];
            $c['order_item_id']       = $oidItem;
            $c['bundle_id']           = $c['bundle_id'] !== null ? (int) $c['bundle_id'] : null;
            $c['product_id']          = $c['product_id'] !== null ? (int) $c['product_id'] : null;
            $c['qty_per_bundle']      = (int)   $c['qty_per_bundle'];
            $c['total_qty']           = (int)   $c['total_qty'];
            $c['unit_price']          = (float) $c['unit_price'];
            $c['returned_qty']        = (int)   $c['returned_qty'];
            $c['restocked_qty']       = (int)   $c['restocked_qty'];
            $c['cancel_restored_qty'] = (int)   $c['cancel_restored_qty'];
            $byItem[$oidItem][] = $c;
        }

        foreach ($items as &$it) {
            $iid = isset($it['id']) ? (int) $it['id'] : 0;
            $it['item_type']           = $it['item_type'] ?? 'product';
            $it['bundle_id']           = isset($it['bundle_id']) && $it['bundle_id'] !== null ? (int) $it['bundle_id'] : null;
            $it['returned_qty']        = isset($it['returned_qty']) ? (int) $it['returned_qty'] : 0;
            $it['restocked_qty']       = isset($it['restocked_qty']) ? (int) $it['restocked_qty'] : 0;
            $it['cancel_restored_qty'] = isset($it['cancel_restored_qty']) ? (int) $it['cancel_restored_qty'] : 0;
            $it['bundle_components']   = $iid && isset($byItem[$iid]) ? $byItem[$iid] : [];
        }
        unset($it);
    }

    /**
     * Get order with items, bundle components, and return events.
     */
    public static function getWithItems(int $id, bool $includeTrashed = false): ?array {
        $db = getDB();
        $deletedClause = $includeTrashed ? "" : "AND deleted_at IS NULL";
        $stmt = $db->prepare("SELECT * FROM orders WHERE id = :id {$deletedClause} LIMIT 1");
        $stmt->execute(['id' => $id]);
        $order = $stmt->fetch(PDO::FETCH_ASSOC);

        if (!$order) return null;

        $itemStmt = $db->prepare("SELECT * FROM order_items WHERE order_id = :order_id ORDER BY id");
        $itemStmt->execute(['order_id' => $id]);
        $items = $itemStmt->fetchAll(PDO::FETCH_ASSOC);

        self::attachBundleComponents($db, $id, $items);
        $order['items'] = $items;

        $retStmt = $db->prepare("
            SELECT r.id, r.idempotency_key, r.reason, r.created_at,
                   GROUP_CONCAT(
                       CONCAT(COALESCE(ori.variant_label, 'Default'), ' x', ori.qty_returned, ' (', ori.condition_type, ')')
                       SEPARATOR '; '
                   ) AS summary
            FROM order_returns r
            LEFT JOIN order_return_items ori ON ori.return_id = r.id
            WHERE r.order_id = :oid
            GROUP BY r.id
            ORDER BY r.created_at DESC
        ");
        $retStmt->execute(['oid' => $id]);
        $order['returns'] = $retStmt->fetchAll(PDO::FETCH_ASSOC);
        $order['stock_deducted'] = (int) ($order['stock_deducted'] ?? 0);

        return $order;
    }

    public static function softDelete(int $id): bool {
        $db = getDB();
        $stmt = $db->prepare("UPDATE orders SET deleted_at = NOW() WHERE id = :id AND deleted_at IS NULL");
        return $stmt->execute(['id' => $id]);
    }

    public static function restore(int $id): bool {
        $db = getDB();
        $stmt = $db->prepare("UPDATE orders SET deleted_at = NULL WHERE id = :id");
        return $stmt->execute(['id' => $id]);
    }

    public static function hardDelete(int $id): bool {
        $db = getDB();
        $stmt = $db->prepare("DELETE FROM orders WHERE id = :id");
        return $stmt->execute(['id' => $id]);
    }

    /**
     * PUBLIC TRACKING — by phone number (max 20 recent orders)
     */
    public static function trackByPhone(string $phone): array {
        $db = getDB();
        $stmt = $db->prepare("
            SELECT id, invoice_number, customer_name, created_at, status,
                   subtotal, delivery, discount_amount, coupon_code, total, payment_method, city
            FROM orders
            WHERE phone = :phone AND deleted_at IS NULL
            ORDER BY created_at DESC
            LIMIT 20
        ");
        $stmt->execute(['phone' => $phone]);
        $orders = $stmt->fetchAll(PDO::FETCH_ASSOC);

        foreach ($orders as &$order) {
            $itemStmt = $db->prepare("
                SELECT id, item_type, bundle_id, product_name, qty, price, original_price,
                       discount_percent, total, size_label, color_name, weight, image_url
                FROM order_items WHERE order_id = :oid ORDER BY id
            ");
            $itemStmt->execute(['oid' => $order['id']]);
            $items = $itemStmt->fetchAll(PDO::FETCH_ASSOC);
            self::attachBundleComponents($db, (int) $order['id'], $items);

            foreach ($items as &$it) {
                $it['price']            = (float) $it['price'];
                $it['total']            = (float) $it['total'];
                $it['qty']              = (int)   $it['qty'];
                $it['original_price']   = isset($it['original_price'])   ? (float) $it['original_price']   : null;
                $it['discount_percent'] = isset($it['discount_percent']) ? (float) $it['discount_percent'] : null;
                unset($it['id']);
            }
            unset($it);

            $order['items']            = $items;
            $order['id']               = (int)   $order['id'];
            $order['total']            = (float) $order['total'];
            $order['subtotal']         = (float) $order['subtotal'];
            $order['delivery']         = (float) $order['delivery'];
            $order['discount_amount']  = (float) ($order['discount_amount'] ?? 0);
            $order['coupon_code']      = $order['coupon_code'] ?? null;
        }
        unset($order);
        return $orders;
    }

    /**
     * PUBLIC TRACKING — by invoice number
     */
    public static function trackByInvoice(string $invoiceNumber): ?array {
        $db = getDB();
        $stmt = $db->prepare("
            SELECT id, invoice_number, customer_name, created_at, status,
                   subtotal, delivery, discount_amount, coupon_code, total, payment_method, city
            FROM orders
            WHERE invoice_number = :inv AND deleted_at IS NULL
            LIMIT 1
        ");
        $stmt->execute(['inv' => $invoiceNumber]);
        $order = $stmt->fetch(PDO::FETCH_ASSOC);
        if (!$order) return null;

        $itemStmt = $db->prepare("
            SELECT id, item_type, bundle_id, product_name, qty, price, original_price,
                   discount_percent, total, size_label, color_name, weight, image_url
            FROM order_items WHERE order_id = :oid ORDER BY id
        ");
        $itemStmt->execute(['oid' => $order['id']]);
        $items = $itemStmt->fetchAll(PDO::FETCH_ASSOC);
        self::attachBundleComponents($db, (int) $order['id'], $items);

        foreach ($items as &$it) {
            $it['price']            = (float) $it['price'];
            $it['total']            = (float) $it['total'];
            $it['qty']              = (int)   $it['qty'];
            $it['original_price']   = isset($it['original_price'])   ? (float) $it['original_price']   : null;
            $it['discount_percent'] = isset($it['discount_percent']) ? (float) $it['discount_percent'] : null;
            unset($it['id']);
        }
        unset($it);

        $order['items']            = $items;
        $order['id']               = (int)   $order['id'];
        $order['total']            = (float) $order['total'];
        $order['subtotal']         = (float) $order['subtotal'];
        $order['delivery']         = (float) $order['delivery'];
        $order['discount_amount']  = (float) ($order['discount_amount'] ?? 0);
        $order['coupon_code']      = $order['coupon_code'] ?? null;
        return $order;
    }

    /**
     * Transition order status inside a transaction with safe partial-return-aware stock restoration.
     * Enforces: eligible_restore = Q - returned_qty - cancel_restored_qty (never restores damaged returns).
     */
    public static function transitionStatusWithStock(int $orderId, string $newStatus, ?int $adminId = null): array {
        $validStatuses = ['pending', 'confirmed', 'processing', 'shipped', 'delivered', 'cancelled'];
        if (!in_array($newStatus, $validStatuses, true)) {
            throw new InvalidArgumentException('Invalid status');
        }

        $db = getDB();
        $db->beginTransaction();

        try {
            $stmt = $db->prepare("SELECT * FROM orders WHERE id = :id AND deleted_at IS NULL FOR UPDATE");
            $stmt->execute(['id' => $orderId]);
            $order = $stmt->fetch(PDO::FETCH_ASSOC);

            if (!$order) {
                $db->rollBack();
                return ['found' => false];
            }

            $oldStatus     = $order['status'];
            $wasCancelled  = ($oldStatus === 'cancelled');
            $nowCancelled  = ($newStatus === 'cancelled');
            $stockDeducted = (int) ($order['stock_deducted'] ?? 0) === 1;

            if (!$wasCancelled && $nowCancelled) {
                // Release any active temporary reservations first
                Inventory::releaseOrderReservations($db, $orderId, 'released');

                if ($stockDeducted) {
                    $itemStmt = $db->prepare("SELECT * FROM order_items WHERE order_id = :oid FOR UPDATE");
                    $itemStmt->execute(['oid' => $orderId]);
                    $items = $itemStmt->fetchAll(PDO::FETCH_ASSOC);

                    foreach ($items as $it) {
                        if (($it['item_type'] ?? 'product') === 'bundle') {
                            $compStmt = $db->prepare("SELECT * FROM order_bundle_items WHERE order_item_id = :oiid FOR UPDATE");
                            $compStmt->execute(['oiid' => $it['id']]);
                            $comps = $compStmt->fetchAll(PDO::FETCH_ASSOC);

                            foreach ($comps as $comp) {
                                $eligible = max(
                                    0,
                                    (int) $comp['total_qty'] - (int) $comp['returned_qty'] - (int) $comp['cancel_restored_qty']
                                );
                                if ($eligible > 0 && !empty($comp['product_id']) && Inventory::hasInventory((int) $comp['product_id'])) {
                                    Inventory::increment(
                                        (int) $comp['product_id'],
                                        $comp['variant_label'],
                                        null,
                                        $eligible,
                                        [
                                            'movement_type' => 'cancel_restore',
                                            'order_id'      => $orderId,
                                            'bundle_id'     => $comp['bundle_id'],
                                            'admin_id'      => $adminId,
                                            'reason'        => "Order #{$order['invoice_number']} cancelled",
                                        ],
                                        $db
                                    );
                                }
                                if ($eligible > 0) {
                                    $db->prepare("
                                        UPDATE order_bundle_items
                                        SET cancel_restored_qty = cancel_restored_qty + :q
                                        WHERE id = :id
                                    ")->execute(['q' => $eligible, 'id' => $comp['id']]);
                                }
                            }
                        } else {
                            $eligible = max(
                                0,
                                (int) $it['qty'] - (int) ($it['returned_qty'] ?? 0) - (int) ($it['cancel_restored_qty'] ?? 0)
                            );
                            $pid = !empty($it['product_id']) ? (int) $it['product_id'] : null;
                            if ($eligible > 0 && $pid && Inventory::hasInventory($pid)) {
                                Inventory::increment(
                                    $pid,
                                    $it['size_label'] ?? null,
                                    $it['color_name'] ?? null,
                                    $eligible,
                                    [
                                        'movement_type' => 'cancel_restore',
                                        'order_id'      => $orderId,
                                        'admin_id'      => $adminId,
                                        'reason'        => "Order #{$order['invoice_number']} cancelled",
                                    ],
                                    $db
                                );
                            }
                            if ($eligible > 0) {
                                $db->prepare("
                                    UPDATE order_items
                                    SET cancel_restored_qty = cancel_restored_qty + :q
                                    WHERE id = :id
                                ")->execute(['q' => $eligible, 'id' => $it['id']]);
                            }
                        }
                    }

                    $db->prepare("UPDATE orders SET status = 'cancelled', cancel_restored_at = NOW() WHERE id = :id")
                       ->execute(['id' => $orderId]);
                } else {
                    // Never deducted physically (unpaid Razorpay / historical untracked)
                    $db->prepare("UPDATE orders SET status = 'cancelled' WHERE id = :id")
                       ->execute(['id' => $orderId]);
                }
            } elseif ($wasCancelled && !$nowCancelled) {
                if ($stockDeducted) {
                    // Re-deduct only what was actually restored at cancellation time
                    $aggregated = [];
                    $deductions = [];
                    $resetItemIds       = [];
                    $resetBundleItemIds = [];

                    $itemStmt = $db->prepare("SELECT * FROM order_items WHERE order_id = :oid FOR UPDATE");
                    $itemStmt->execute(['oid' => $orderId]);
                    $items = $itemStmt->fetchAll(PDO::FETCH_ASSOC);

                    foreach ($items as $it) {
                        if (($it['item_type'] ?? 'product') === 'bundle') {
                            $compStmt = $db->prepare("SELECT * FROM order_bundle_items WHERE order_item_id = :oiid FOR UPDATE");
                            $compStmt->execute(['oiid' => $it['id']]);
                            foreach ($compStmt->fetchAll(PDO::FETCH_ASSOC) as $comp) {
                                $q = (int) ($comp['cancel_restored_qty'] ?? 0);
                                if ($q <= 0 || empty($comp['product_id'])) continue;
                                $invRow = Inventory::findExactVariantRow($db, (int) $comp['product_id'], $comp['variant_label']);
                                if (!$invRow) {
                                    throw new Exception("Cannot reactivate order: component \"{$comp['product_name']}\" inventory missing.");
                                }
                                $invId = (int) $invRow['id'];
                                $label = $comp['variant_label'] ? "{$comp['product_name']} ({$comp['variant_label']})" : $comp['product_name'];
                                if (!isset($aggregated[$invId])) {
                                    $aggregated[$invId] = ['qty' => 0, 'label' => $label];
                                }
                                $aggregated[$invId]['qty'] += $q;
                                $deductions[] = [
                                    'inventory_id'  => $invId,
                                    'product_id'    => (int) $comp['product_id'],
                                    'variant_label' => $comp['variant_label'],
                                    'qty'           => $q,
                                    'movement_type' => 'bundle_sale',
                                    'bundle_id'     => $comp['bundle_id'],
                                    'reason'        => "Order #{$order['invoice_number']} reactivated",
                                ];
                                $resetBundleItemIds[] = (int) $comp['id'];
                            }
                        } else {
                            $q   = (int) ($it['cancel_restored_qty'] ?? 0);
                            $pid = !empty($it['product_id']) ? (int) $it['product_id'] : null;
                            if ($q <= 0 || !$pid || !Inventory::hasInventory($pid)) continue;
                            $invRow = Inventory::resolveRowForSale($db, $pid, $it['size_label'] ?? null, $it['color_name'] ?? null);
                            if (!$invRow) continue;
                            $invId = (int) $invRow['id'];
                            $label = $it['product_name'];
                            if (!isset($aggregated[$invId])) {
                                $aggregated[$invId] = ['qty' => 0, 'label' => $label];
                            }
                            $aggregated[$invId]['qty'] += $q;
                            $deductions[] = [
                                'inventory_id'  => $invId,
                                'product_id'    => $pid,
                                'variant_label' => $invRow['size'] ?? $it['size_label'],
                                'qty'           => $q,
                                'movement_type' => 'sale',
                                'bundle_id'     => null,
                                'reason'        => "Order #{$order['invoice_number']} reactivated",
                            ];
                            $resetItemIds[] = (int) $it['id'];
                        }
                    }

                    if (!empty($aggregated)) {
                        $lockedRows = Inventory::lockAndValidateDemand($db, $aggregated);
                        Inventory::deductLockedWithLedger($db, $orderId, $deductions, $lockedRows);
                    }
                    if (!empty($resetItemIds)) {
                        $ph = implode(',', array_fill(0, count($resetItemIds), '?'));
                        $db->prepare("UPDATE order_items SET cancel_restored_qty = 0 WHERE id IN ({$ph})")->execute($resetItemIds);
                    }
                    if (!empty($resetBundleItemIds)) {
                        $ph = implode(',', array_fill(0, count($resetBundleItemIds), '?'));
                        $db->prepare("UPDATE order_bundle_items SET cancel_restored_qty = 0 WHERE id IN ({$ph})")->execute($resetBundleItemIds);
                    }
                    $db->prepare("UPDATE orders SET status = :st, cancel_restored_at = NULL WHERE id = :id")
                       ->execute(['st' => $newStatus, 'id' => $orderId]);
                } else {
                    $db->prepare("UPDATE orders SET status = :st WHERE id = :id")
                       ->execute(['st' => $newStatus, 'id' => $orderId]);
                }
            } else {
                $db->prepare("UPDATE orders SET status = :st WHERE id = :id")
                   ->execute(['st' => $newStatus, 'id' => $orderId]);
            }

            $db->commit();
            return ['found' => true, 'status' => $newStatus];
        } catch (\Throwable $e) {
            if ($db->inTransaction()) {
                $db->rollBack();
            }
            throw $e;
        }
    }

    /**
     * Record a partial or full return (component-level for bundles, item-level for products).
     * Supports idempotency via unique idempotency_key and distinguishes 'restockable' vs 'damaged'.
     */
    public static function recordPartialReturn(int $orderId, array $payload, ?int $adminId = null): array {
        $idempotencyKey = trim((string) ($payload['idempotency_key'] ?? ''));
        $reason         = trim((string) ($payload['reason'] ?? ''));
        $reqItems       = $payload['items'] ?? [];

        if ($idempotencyKey === '' || strlen($idempotencyKey) > 64) {
            throw new InvalidArgumentException('Valid idempotency_key is required (max 64 chars).');
        }
        if (!is_array($reqItems) || empty($reqItems)) {
            throw new InvalidArgumentException('Select at least one item to return.');
        }

        $db = getDB();
        $db->beginTransaction();

        try {
            $oStmt = $db->prepare("SELECT * FROM orders WHERE id = :id AND deleted_at IS NULL FOR UPDATE");
            $oStmt->execute(['id' => $orderId]);
            $order = $oStmt->fetch(PDO::FETCH_ASSOC);
            if (!$order) {
                throw new InvalidArgumentException('Order not found.');
            }

            // Idempotency guard
            $idemStmt = $db->prepare("SELECT * FROM order_returns WHERE idempotency_key = :k LIMIT 1");
            $idemStmt->execute(['k' => $idempotencyKey]);
            if ($existing = $idemStmt->fetch(PDO::FETCH_ASSOC)) {
                if ((int) $existing['order_id'] !== $orderId) {
                    throw new InvalidArgumentException('Idempotency key is already used by another order.');
                }
                $db->commit();
                return ['already_processed' => true, 'return_id' => (int) $existing['id']];
            }

            if ((int) ($order['stock_deducted'] ?? 0) !== 1) {
                throw new InvalidArgumentException('Cannot process physical return because stock was never deducted for this order.');
            }
            if ($order['status'] === 'cancelled') {
                throw new InvalidArgumentException('Cannot process return on a cancelled order.');
            }

            $retIns = $db->prepare("
                INSERT INTO order_returns (order_id, idempotency_key, admin_id, reason)
                VALUES (:oid, :ikey, :aid, :reason)
            ");
            $retIns->execute([
                'oid'    => $orderId,
                'ikey'   => $idempotencyKey,
                'aid'    => $adminId,
                'reason' => $reason !== '' ? mb_substr($reason, 0, 255) : null,
            ]);
            $returnId = (int) $db->lastInsertId();

            $retItemIns = $db->prepare("
                INSERT INTO order_return_items
                    (return_id, order_item_id, order_bundle_item_id, product_id, variant_label,
                     qty_returned, qty_restocked, condition_type)
                VALUES
                    (:rid, :oiid, :obiid, :pid, :vlabel, :qret, :qres, :cond)
            ");

            foreach ($reqItems as $req) {
                $qty  = (int) ($req['qty'] ?? 0);
                $cond = in_array($req['condition_type'] ?? '', ['restockable', 'damaged'], true)
                    ? $req['condition_type']
                    : 'restockable';

                if ($qty < 1) {
                    throw new InvalidArgumentException('Return quantity must be at least 1.');
                }

                $bundleCompId = !empty($req['order_bundle_item_id']) ? (int) $req['order_bundle_item_id'] : null;

                if ($bundleCompId !== null) {
                    $cStmt = $db->prepare("SELECT * FROM order_bundle_items WHERE id = :id AND order_id = :oid FOR UPDATE");
                    $cStmt->execute(['id' => $bundleCompId, 'oid' => $orderId]);
                    $comp = $cStmt->fetch(PDO::FETCH_ASSOC);
                    if (!$comp) {
                        throw new InvalidArgumentException("Bundle component #{$bundleCompId} not found on this order.");
                    }

                    $remaining = (int) $comp['total_qty'] - (int) $comp['returned_qty'] - (int) $comp['cancel_restored_qty'];
                    if ($qty > $remaining) {
                        throw new InvalidArgumentException("Only {$remaining} unit(s) of \"{$comp['product_name']}\" remain returnable.");
                    }

                    $restockQty = ($cond === 'restockable') ? $qty : 0;

                    $db->prepare("
                        UPDATE order_bundle_items
                        SET returned_qty = returned_qty + :r,
                            restocked_qty = restocked_qty + :rs
                        WHERE id = :id
                    ")->execute(['r' => $qty, 'rs' => $restockQty, 'id' => $bundleCompId]);

                    $retItemIns->execute([
                        'rid'    => $returnId,
                        'oiid'   => (int) $comp['order_item_id'],
                        'obiid'  => $bundleCompId,
                        'pid'    => $comp['product_id'],
                        'vlabel' => $comp['variant_label'],
                        'qret'   => $qty,
                        'qres'   => $restockQty,
                        'cond'   => $cond,
                    ]);

                    if ($restockQty > 0 && !empty($comp['product_id']) && Inventory::hasInventory((int) $comp['product_id'])) {
                        Inventory::increment(
                            (int) $comp['product_id'],
                            $comp['variant_label'],
                            null,
                            $restockQty,
                            [
                                'movement_type' => 'return_received',
                                'order_id'      => $orderId,
                                'bundle_id'     => $comp['bundle_id'],
                                'return_id'     => $returnId,
                                'admin_id'      => $adminId,
                                'reason'        => $reason !== '' ? $reason : "Return restocked (#{$order['invoice_number']})",
                            ],
                            $db
                        );
                    }
                } else {
                    $oiId = (int) ($req['order_item_id'] ?? 0);
                    $iStmt = $db->prepare("SELECT * FROM order_items WHERE id = :id AND order_id = :oid FOR UPDATE");
                    $iStmt->execute(['id' => $oiId, 'oid' => $orderId]);
                    $item = $iStmt->fetch(PDO::FETCH_ASSOC);
                    if (!$item) {
                        throw new InvalidArgumentException("Order item #{$oiId} not found on this order.");
                    }
                    if (($item['item_type'] ?? 'product') === 'bundle') {
                        throw new InvalidArgumentException('Please specify individual component items when returning a Combo Pack.');
                    }

                    $remaining = (int) $item['qty'] - (int) ($item['returned_qty'] ?? 0) - (int) ($item['cancel_restored_qty'] ?? 0);
                    if ($qty > $remaining) {
                        throw new InvalidArgumentException("Only {$remaining} unit(s) of \"{$item['product_name']}\" remain returnable.");
                    }

                    $restockQty = ($cond === 'restockable') ? $qty : 0;

                    $db->prepare("
                        UPDATE order_items
                        SET returned_qty = returned_qty + :r,
                            restocked_qty = restocked_qty + :rs
                        WHERE id = :id
                    ")->execute(['r' => $qty, 'rs' => $restockQty, 'id' => $oiId]);

                    $retItemIns->execute([
                        'rid'    => $returnId,
                        'oiid'   => $oiId,
                        'obiid'  => null,
                        'pid'    => $item['product_id'],
                        'vlabel' => $item['size_label'],
                        'qret'   => $qty,
                        'qres'   => $restockQty,
                        'cond'   => $cond,
                    ]);

                    if ($restockQty > 0 && !empty($item['product_id']) && Inventory::hasInventory((int) $item['product_id'])) {
                        Inventory::increment(
                            (int) $item['product_id'],
                            $item['size_label'] ?? null,
                            $item['color_name'] ?? null,
                            $restockQty,
                            [
                                'movement_type' => 'return_received',
                                'order_id'      => $orderId,
                                'return_id'     => $returnId,
                                'admin_id'      => $adminId,
                                'reason'        => $reason !== '' ? $reason : "Return restocked (#{$order['invoice_number']})",
                            ],
                            $db
                        );
                    }
                }
            }

            $db->commit();
            return ['already_processed' => false, 'return_id' => $returnId];
        } catch (\Throwable $e) {
            if ($db->inTransaction()) {
                $db->rollBack();
            }
            throw $e;
        }
    }

    /**
     * Legacy updateStatus wrapper (kept for any direct callers).
     */
    public static function updateStatus(int $id, string $status): bool {
        $db = getDB();
        $stmt = $db->prepare("UPDATE orders SET status = :status WHERE id = :id AND deleted_at IS NULL");
        return $stmt->execute(['status' => $status, 'id' => $id]);
    }

    public static function updatePayment(int $id, string $method, ?string $ref = null): bool {
        $db = getDB();
        $stmt = $db->prepare("UPDATE orders SET payment_method = :method, payment_ref = :ref WHERE id = :id");
        return $stmt->execute(['method' => $method, 'ref' => $ref, 'id' => $id]);
    }

    public static function getAnalytics(): array {
        $db = getDB();

        $periods = [
            'today' => "DATE(created_at) = CURDATE()",
            'week'  => "created_at >= DATE_SUB(CURDATE(), INTERVAL 7 DAY)",
            'month' => "created_at >= DATE_SUB(CURDATE(), INTERVAL 30 DAY)",
            'total' => "1=1",
        ];

        $result = [];
        foreach ($periods as $key => $condition) {
            $stmt = $db->query(
                "SELECT COUNT(*) as cnt, COALESCE(SUM(total), 0) as revenue FROM orders WHERE deleted_at IS NULL AND {$condition}"
            );
            $row = $stmt->fetch(PDO::FETCH_ASSOC);
            $result[$key] = [
                'count'   => (int) $row['cnt'],
                'revenue' => (float) $row['revenue'],
            ];
        }

        $statusStmt = $db->query(
            "SELECT status, COUNT(*) as cnt FROM orders WHERE deleted_at IS NULL GROUP BY status"
        );
        $statusCounts = [];
        foreach ($statusStmt->fetchAll(PDO::FETCH_ASSOC) as $row) {
            $statusCounts[$row['status']] = (int) $row['cnt'];
        }
        $result['by_status'] = $statusCounts;

        $pmStmt = $db->query(
            "SELECT COALESCE(payment_method, 'unknown') as method, COUNT(*) as cnt FROM orders WHERE deleted_at IS NULL GROUP BY payment_method"
        );
        $pmCounts = [];
        foreach ($pmStmt->fetchAll(PDO::FETCH_ASSOC) as $row) {
            $pmCounts[$row['method']] = (int) $row['cnt'];
        }
        $result['by_payment'] = $pmCounts;

        $trashStmt = $db->query("SELECT COUNT(*) FROM orders WHERE deleted_at IS NOT NULL");
        $result['trashed'] = (int) $trashStmt->fetchColumn();

        return $result;
    }

    public static function getDailyChart(int $days = 14): array {
        $db = getDB();
        $stmt = $db->prepare(
            "SELECT DATE(created_at) as date, COUNT(*) as orders, COALESCE(SUM(total), 0) as revenue
             FROM orders
             WHERE deleted_at IS NULL AND created_at >= DATE_SUB(CURDATE(), INTERVAL :days DAY)
             GROUP BY DATE(created_at)
             ORDER BY date ASC"
        );
        $stmt->execute(['days' => $days]);
        $rows = $stmt->fetchAll(PDO::FETCH_ASSOC);

        $data = [];
        for ($i = $days - 1; $i >= 0; $i--) {
            $date = date('Y-m-d', strtotime("-{$i} days"));
            $data[$date] = [
                'date'    => $date,
                'day'     => date('D d', strtotime($date)),
                'orders'  => 0,
                'revenue' => 0.0,
            ];
        }
        foreach ($rows as $row) {
            if (isset($data[$row['date']])) {
                $data[$row['date']]['orders']  = (int) $row['orders'];
                $data[$row['date']]['revenue'] = (float) $row['revenue'];
            }
        }

        return array_values($data);
    }

    // =========================================================================
    // RAZORPAY PAYMENT & 15-MINUTE STOCK RESERVATION METHODS
    // =========================================================================

    /**
     * Create a PENDING order for Razorpay online payment + acquire 15-minute stock reservations.
     */
    public static function createPending(
        array   $orderData,
        array   $items,
        ?float  $proposedDelivery = null,
        ?string $couponCode       = null,
        float   $proposedDiscount = 0
    ): array {
        $db = getDB();

        try {
            $db->beginTransaction();

            $invoiceNumber = self::generateUniqueInvoiceNumber($db);

            $resolved         = self::resolveCartItemsAndDemands($db, $items, true);
            $resolvedItems    = $resolved['items'];
            $aggregatedDemand = $resolved['aggregated_demand'];
            $subtotal         = $resolved['subtotal'];
            $eligibleSubtotal = $resolved['eligible_subtotal'];

            // Lock inventory deterministically & validate availability (physical - active reservations)
            Inventory::lockAndValidateDemand($db, $aggregatedDemand);

            $activeRule = DeliveryRule::getActive();
            $delivery   = self::calculateDelivery($subtotal, $activeRule);

            $discountAmount    = 0.0;
            $appliedCouponCode = null;

            if (!empty($couponCode)) {
                if ($eligibleSubtotal <= 0) {
                    throw new Exception('Coupons cannot be applied to Combo Packs in your cart.');
                }
                $coupon = Coupon::findByCode($couponCode);
                if (!$coupon) {
                    throw new Exception('Invalid coupon code.');
                }
                $validation = Coupon::validate($coupon, $eligibleSubtotal);
                if (!$validation['valid']) {
                    throw new Exception($validation['message']);
                }
                $discountAmount    = $validation['discount_amount'];
                $appliedCouponCode = strtoupper(trim($couponCode));
            }

            $total = round(max(0, $subtotal + $delivery - $discountAmount), 2);

            $stmt = $db->prepare("
                INSERT INTO orders
                    (invoice_number, customer_name, phone, address, city, pincode, notes,
                     subtotal, delivery, discount_amount, coupon_code, total,
                     payment_method, payment_status, stock_deducted)
                VALUES
                    (:invoice, :name, :phone, :address, :city, :pincode, :notes,
                     :subtotal, :delivery, :discount_amount, :coupon_code, :total,
                     'razorpay', 'pending', 0)
            ");
            $stmt->execute([
                'invoice'         => $invoiceNumber,
                'name'            => htmlspecialchars($orderData['customer_name'], ENT_QUOTES, 'UTF-8'),
                'phone'           => htmlspecialchars($orderData['phone'], ENT_QUOTES, 'UTF-8'),
                'address'         => htmlspecialchars($orderData['address'], ENT_QUOTES, 'UTF-8'),
                'city'            => htmlspecialchars($orderData['city'], ENT_QUOTES, 'UTF-8'),
                'pincode'         => htmlspecialchars($orderData['pincode'], ENT_QUOTES, 'UTF-8'),
                'notes'           => htmlspecialchars($orderData['notes'] ?? '', ENT_QUOTES, 'UTF-8'),
                'subtotal'        => $subtotal,
                'delivery'        => $delivery,
                'discount_amount' => $discountAmount,
                'coupon_code'     => $appliedCouponCode,
                'total'           => $total,
            ]);

            $orderId = (int) $db->lastInsertId();

            self::insertOrderItemsAndSnapshots($db, $orderId, $resolvedItems);

            // Reserve stock for 15 minutes
            Inventory::reserveForOrder($db, $orderId, $aggregatedDemand, 15);

            $db->commit();

            return [
                'id'              => $orderId,
                'invoice_number'  => $invoiceNumber,
                'subtotal'        => $subtotal,
                'delivery'        => $delivery,
                'discount_amount' => $discountAmount,
                'coupon_code'     => $appliedCouponCode,
                'total'           => $total,
            ];

        } catch (Exception $e) {
            if ($db->inTransaction()) {
                $db->rollBack();
            }
            throw $e;
        }
    }

    public static function getById(int $id): ?array {
        $db   = getDB();
        $stmt = $db->prepare("SELECT * FROM orders WHERE id = :id LIMIT 1");
        $stmt->execute(['id' => $id]);
        $row  = $stmt->fetch(PDO::FETCH_ASSOC);
        return $row ?: null;
    }

    public static function setRazorpayOrderId(int $localOrderId, string $rzpOrderId): bool {
        $db   = getDB();
        $stmt = $db->prepare(
            "UPDATE orders SET razorpay_order_id = :rzp_id WHERE id = :id AND payment_status = 'pending'"
        );
        return $stmt->execute(['rzp_id' => $rzpOrderId, 'id' => $localOrderId]);
    }

    /**
     * Mark a pending order as paid after Razorpay signature verification.
     * Converts reserved stock into physical deductions atomically.
     * If reservation expired and stock was sold elsewhere, marks 'paid_stock_conflict' (HTTP 409) without negative stock.
     *
     * @return array{ok: bool, conflict: bool, already_paid?: bool}
     */
    public static function markPaid(
        int    $localOrderId,
        string $rzpPaymentId,
        string $rzpSignature
    ): array {
        $db = getDB();

        try {
            $db->beginTransaction();

            $stmt = $db->prepare("SELECT * FROM orders WHERE id = :id FOR UPDATE");
            $stmt->execute(['id' => $localOrderId]);
            $order = $stmt->fetch(PDO::FETCH_ASSOC);

            if (!$order) {
                throw new Exception("Order #{$localOrderId} not found");
            }
            if ($order['payment_status'] === 'paid') {
                $db->commit();
                return ['ok' => true, 'conflict' => false, 'already_paid' => true];
            }
            if ($order['payment_status'] === 'paid_stock_conflict') {
                $db->commit();
                return ['ok' => false, 'conflict' => true];
            }
            if ($order['payment_status'] !== 'pending') {
                throw new Exception("Order #{$localOrderId} is not in a payable state");
            }

            $itemStmt = $db->prepare(
                "SELECT id, item_type, bundle_id, product_id, product_name, size_label, color_name, qty
                 FROM order_items WHERE order_id = :oid"
            );
            $itemStmt->execute(['oid' => $localOrderId]);
            $items = $itemStmt->fetchAll(PDO::FETCH_ASSOC);

            $compStmt = $db->prepare("SELECT * FROM order_bundle_items WHERE order_id = :oid");
            $compStmt->execute(['oid' => $localOrderId]);
            $compsByOi = [];
            foreach ($compStmt->fetchAll(PDO::FETCH_ASSOC) as $c) {
                $compsByOi[(int) $c['order_item_id']][] = $c;
            }

            $aggregatedDemand = [];
            $deductions       = [];
            $missingInventory = false;

            foreach ($items as $it) {
                $oiId = (int) $it['id'];
                if (($it['item_type'] ?? 'product') === 'bundle') {
                    foreach ($compsByOi[$oiId] ?? [] as $comp) {
                        $pid = !empty($comp['product_id']) ? (int) $comp['product_id'] : null;
                        if (!$pid) continue;
                        $invRow = Inventory::findExactVariantRow($db, $pid, $comp['variant_label']);
                        if (!$invRow) {
                            $missingInventory = true;
                            break 2;
                        }
                        $invId  = (int) $invRow['id'];
                        $totQty = (int) $comp['total_qty'];
                        $label  = $comp['variant_label']
                            ? "{$comp['product_name']} ({$comp['variant_label']})"
                            : $comp['product_name'];

                        if (!isset($aggregatedDemand[$invId])) {
                            $aggregatedDemand[$invId] = ['qty' => 0, 'label' => $label];
                        }
                        $aggregatedDemand[$invId]['qty'] += $totQty;
                        $deductions[] = [
                            'inventory_id'  => $invId,
                            'product_id'    => $pid,
                            'variant_label' => $comp['variant_label'],
                            'qty'           => $totQty,
                            'movement_type' => 'bundle_sale',
                            'bundle_id'     => $comp['bundle_id'],
                            'reason'        => "Paid order #{$order['invoice_number']}: {$it['product_name']}",
                        ];
                    }
                } else {
                    $pid = !empty($it['product_id']) ? (int) $it['product_id'] : null;
                    if (!$pid || !Inventory::hasInventory($pid)) continue;
                    $invRow = Inventory::resolveRowForSale($db, $pid, $it['size_label'] ?? null, $it['color_name'] ?? null);
                    if (!$invRow) continue;
                    $invId = (int) $invRow['id'];
                    if (!isset($aggregatedDemand[$invId])) {
                        $aggregatedDemand[$invId] = ['qty' => 0, 'label' => $it['product_name']];
                    }
                    $aggregatedDemand[$invId]['qty'] += (int) $it['qty'];
                    $deductions[] = [
                        'inventory_id'  => $invId,
                        'product_id'    => $pid,
                        'variant_label' => $invRow['size'] ?? $it['size_label'],
                        'qty'           => (int) $it['qty'],
                        'movement_type' => 'sale',
                        'bundle_id'     => null,
                        'reason'        => "Paid order #{$order['invoice_number']}",
                    ];
                }
            }

            $stockOk    = !$missingInventory;
            $lockedRows = [];
            if ($stockOk && !empty($aggregatedDemand)) {
                try {
                    // Exclude this order's own active reservation when validating availability
                    $lockedRows = Inventory::lockAndValidateDemand($db, $aggregatedDemand, $localOrderId);
                } catch (Exception $se) {
                    $stockOk = false;
                    error_log("[Razorpay] Stock conflict for order #{$order['invoice_number']}: " . $se->getMessage());
                }
            }

            if (!$stockOk) {
                Inventory::releaseOrderReservations($db, $localOrderId, 'expired');
                $db->prepare("
                    UPDATE orders SET
                        payment_status      = 'paid_stock_conflict',
                        status              = 'cancelled',
                        stock_deducted      = 0,
                        razorpay_payment_id = :pay_id,
                        razorpay_signature  = :signature,
                        paid_at             = NOW()
                    WHERE id = :id
                ")->execute([
                    'pay_id'    => $rzpPaymentId,
                    'signature' => $rzpSignature,
                    'id'        => $localOrderId,
                ]);
                $db->commit();

                try {
                    Notification::create(
                        'stock_conflict',
                        $localOrderId,
                        "URGENT: Late/expired payment captured on #{$order['invoice_number']} (Payment {$rzpPaymentId}) after stock sold out — refund customer!"
                    );
                } catch (Exception $ne) {
                    error_log('[Razorpay] Conflict notification failed: ' . $ne->getMessage());
                }

                return ['ok' => false, 'conflict' => true];
            }

            if (!empty($deductions)) {
                Inventory::deductLockedWithLedger($db, $localOrderId, $deductions, $lockedRows);
            }
            Inventory::releaseOrderReservations($db, $localOrderId, 'consumed');

            $upd = $db->prepare("
                UPDATE orders SET
                    payment_status      = 'paid',
                    status              = 'confirmed',
                    stock_deducted      = 1,
                    razorpay_payment_id = :pay_id,
                    razorpay_signature  = :signature,
                    paid_at             = NOW()
                WHERE id = :id
            ");
            $upd->execute([
                'pay_id'    => $rzpPaymentId,
                'signature' => $rzpSignature,
                'id'        => $localOrderId,
            ]);

            $db->commit();

            if (!empty($order['coupon_code'])) {
                try {
                    Coupon::incrementUsage($order['coupon_code']);
                } catch (Exception $ce) {
                    error_log('[Razorpay] Coupon usage increment failed: ' . $ce->getMessage());
                }
            }

            try {
                $customerName = $order['customer_name'];
                $total        = number_format((float) $order['total'], 2);
                Notification::create(
                    'new_order',
                    $localOrderId,
                    "Paid order #{$order['invoice_number']} from {$customerName} — ₹{$total}"
                );
            } catch (Exception $ne) {
                error_log('[Razorpay] Notification creation failed: ' . $ne->getMessage());
            }

            return ['ok' => true, 'conflict' => false];

        } catch (Exception $e) {
            if ($db->inTransaction()) {
                $db->rollBack();
            }
            throw $e;
        }
    }

    /**
     * Mark a pending payment order as failed and release any active stock reservations.
     */
    public static function cancelPendingPayment(int $localOrderId): bool {
        $db = getDB();
        $db->beginTransaction();
        try {
            Inventory::releaseOrderReservations($db, $localOrderId, 'released');
            $stmt = $db->prepare(
                "UPDATE orders SET payment_status = 'failed', status = 'cancelled'
                 WHERE id = :id AND payment_status = 'pending' AND stock_deducted = 0"
            );
            $ok = $stmt->execute(['id' => $localOrderId]);
            $db->commit();
            return $ok;
        } catch (\Throwable $e) {
            if ($db->inTransaction()) {
                $db->rollBack();
            }
            return false;
        }
    }
}
