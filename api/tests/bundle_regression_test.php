<?php
/**
 * Comprehensive Automated Regression Suite — Deepthi Living Product Bundles / Combo Packs
 * Tests all 18 required scenarios against live MySQL without leaving test data behind.
 *
 * Run: php api/tests/bundle_regression_test.php
 */

declare(strict_types=1);

require_once __DIR__ . '/../config/database.php';
require_once __DIR__ . '/../models/Product.php';
require_once __DIR__ . '/../models/Inventory.php';
require_once __DIR__ . '/../models/InventoryMovement.php';
require_once __DIR__ . '/../models/Bundle.php';
require_once __DIR__ . '/../models/Order.php';
require_once __DIR__ . '/../models/Coupon.php';
require_once __DIR__ . '/../models/Notification.php';

$db = getDB();
$passed = 0;
$failed = 0;
$failures = [];

$createdProductIds = [];
$createdBundleIds  = [];
$createdOrderIds   = [];
$createdCouponIds  = [];

function assertTrue(bool $cond, string $label): void {
    global $passed, $failed, $failures;
    if ($cond) {
        $passed++;
        echo "  [PASS] {$label}\n";
    } else {
        $failed++;
        $failures[] = $label;
        echo "  [FAIL] {$label}\n";
    }
}

function assertThrows(callable $fn, string $label): void {
    global $passed, $failed, $failures;
    try {
        $fn();
        $failed++;
        $failures[] = $label . ' (did not throw)';
        echo "  [FAIL] {$label} — expected exception, none thrown\n";
    } catch (\Throwable $e) {
        $passed++;
        echo "  [PASS] {$label} (" . $e->getMessage() . ")\n";
    }
}

try {
    echo "=== Deepthi Living Combo Packs Regression Suite ===\n\n";

    // ── Seed isolated test products, inventory & coupon ──────────────────────
    $suffix = bin2hex(random_bytes(3));
    $pIns = $db->prepare("
        INSERT INTO products (name, slug, category, weight, price, discount_price, variants_json, status)
        VALUES (:name, :slug, 'home-wellness', '500 ml', :price, :disc, :vjson, 'active')
    ");

    // Product A: Liquid Dishwash (500 ml = 10 stock, 1 L = UNTRACKED)
    $pIns->execute([
        'name'  => "Test Dishwash {$suffix}",
        'slug'  => "test-dishwash-{$suffix}",
        'price' => 250,
        'disc'  => 199,
        'vjson' => json_encode([
            ['label' => '500 ml', 'price' => 250],
            ['label' => '1 L',    'price' => 450],
        ]),
    ]);
    $prodA = (int) $db->lastInsertId();
    $createdProductIds[] = $prodA;
    Inventory::upsertBulk($prodA, [['size' => '500 ml', 'color' => null, 'stock' => 10]]);

    // Product B: Floor Cleaner (1 L = 4 stock, 2 L = 20 stock)
    $pIns->execute([
        'name'  => "Test Floor Cleaner {$suffix}",
        'slug'  => "test-floor-{$suffix}",
        'price' => 300,
        'disc'  => null,
        'vjson' => json_encode([
            ['label' => '1 L', 'price' => 300],
            ['label' => '2 L', 'price' => 550],
        ]),
    ]);
    $prodB = (int) $db->lastInsertId();
    $createdProductIds[] = $prodB;
    Inventory::upsertBulk($prodB, [
        ['size' => '1 L', 'color' => null, 'stock' => 4],
        ['size' => '2 L', 'color' => null, 'stock' => 20],
    ]);

    // Coupon
    $couponCode = strtoupper("TEST{$suffix}");
    $db->prepare("INSERT INTO coupons (code, type, value, is_active) VALUES (:c, 'percentage', 10, 1)")
       ->execute(['c' => $couponCode]);
    $createdCouponIds[] = (int) $db->lastInsertId();

    $cust = [
        'customer_name' => 'QA Tester',
        'phone'         => '9876543210',
        'address'       => '123 Test Street',
        'city'          => 'Hyderabad',
        'pincode'       => '500001',
        'notes'         => 'Automated test',
    ];

    // 1. Untracked inventory blocked
    echo "1. Untracked inventory & variant integrity\n";
    assertThrows(function () use ($prodA, $suffix) {
        Bundle::create([
            'name'         => "Bad Bundle {$suffix}",
            'bundle_price' => 399,
            'items'        => [['product_id' => $prodA, 'variant_label' => '1 L', 'quantity_required' => 1]],
        ]);
    }, 'Blocks adding untracked variant (1 L) to bundle');

    // Create valid Bundle 1 (allow_coupons = false by default) & Bundle 2 sharing ProdB (1 L)
    $b1Id = Bundle::create([
        'name'         => "Kitchen Care {$suffix}",
        'bundle_price' => 420,
        'items'        => [
            ['product_id' => $prodA, 'variant_label' => '500 ml', 'quantity_required' => 1],
            ['product_id' => $prodB, 'variant_label' => '1 L',    'quantity_required' => 1],
        ],
    ]);
    $createdBundleIds[] = $b1Id;

    $b2Id = Bundle::create([
        'name'          => "Mega Refill {$suffix}",
        'bundle_price'  => 650,
        'allow_coupons' => true,
        'items'         => [
            ['product_id' => $prodB, 'variant_label' => '1 L', 'quantity_required' => 2],
            ['product_id' => $prodB, 'variant_label' => '2 L', 'quantity_required' => 1],
        ],
    ]);
    $createdBundleIds[] = $b2Id;

    $b1 = Bundle::findById($b1Id);
    $b2 = Bundle::findById($b2Id);
    assertTrue($b1 !== null && $b1['allow_coupons'] === false, 'Bundle allow_coupons defaults to OFF');
    assertTrue($b1['available_stock'] === 4, 'Bundle 1 derived availability = MIN(10/1, 4/1) = 4');
    assertTrue($b2['available_stock'] === 2, 'Bundle 2 derived availability = MIN(floor(4/2), 20/1) = 2');

    // 2. Coupon stacking check
    echo "\n2. Coupon stacking rules\n";
    assertThrows(function () use ($cust, $b1Id, $couponCode) {
        Order::create($cust, [['item_type' => 'bundle', 'bundle_id' => $b1Id, 'qty' => 1]], null, $couponCode);
    }, 'Rejects coupon when cart only has bundle with allow_coupons=0');

    // Mixed cart coupon applies ONLY to coupon-eligible items (ProdA ₹199)
    $resolvedMixed = Order::resolveCartItemsAndDemands($db, [
        ['item_type' => 'bundle',  'bundle_id' => $b1Id, 'qty' => 1], // ₹420, allow_coupons=false
        ['item_type' => 'product', 'product_id' => $prodA, 'size' => '500 ml', 'qty' => 1], // ₹199, eligible
    ]);
    assertTrue($resolvedMixed['subtotal'] === 619.0, 'Mixed cart subtotal = 420 + 199 = 619');
    assertTrue($resolvedMixed['eligible_subtotal'] === 199.0, 'Mixed cart coupon eligible_subtotal = 199 only');

    // 3. Individual product purchase reduces shared bundle availability
    echo "\n3. Individual product sale updates bundle availability\n";
    $oIndiv = Order::create($cust, [
        ['item_type' => 'product', 'product_id' => $prodB, 'size' => '1 L', 'qty' => 1],
    ]);
    $createdOrderIds[] = $oIndiv['id'];
    assertTrue(Inventory::checkStock($prodB, '1 L', null) === 3, 'ProdB 1 L stock reduced 4 -> 3');
    $b1After = Bundle::findById($b1Id);
    assertTrue($b1After['available_stock'] === 3, 'Bundle 1 availability auto-updated 4 -> 3');

    // 4. Aggregated cart oversell protection (1x B2 needs 2 of ProdB 1L + 1x B1 needs 1 + 1x ProdB = 4 > 3 available)
    echo "\n4. Cart-wide aggregated demand & oversell rollback\n";
    assertThrows(function () use ($cust, $b1Id, $b2Id, $prodB) {
        Order::create($cust, [
            ['item_type' => 'bundle',  'bundle_id' => $b2Id, 'qty' => 1], // needs 2
            ['item_type' => 'bundle',  'bundle_id' => $b1Id, 'qty' => 1], // needs 1
            ['item_type' => 'product', 'product_id' => $prodB, 'size' => '1 L', 'qty' => 1], // needs 1 => total 4 > 3!
        ]);
    }, 'Rejects aggregated cart demand exceeding shared component stock');
    assertTrue(Inventory::checkStock($prodB, '1 L', null) === 3, 'ProdB 1 L untouched at 3 after failed checkout');
    assertTrue(Inventory::checkStock($prodA, '500 ml', null) === 10, 'ProdA untouched at 10 after rollback');

    // 5. Bundle sale deducts component inventory + stores snapshot
    echo "\n5. Bundle purchase & immutable snapshot\n";
    $oBundle = Order::create($cust, [
        ['item_type' => 'bundle', 'bundle_id' => $b1Id, 'qty' => 2], // deducts 2 ProdA (10->8), 2 ProdB 1L (3->1)
    ]);
    $createdOrderIds[] = $oBundle['id'];
    assertTrue(Inventory::checkStock($prodA, '500 ml', null) === 8, 'Bundle sale deducted ProdA 10 -> 8');
    assertTrue(Inventory::checkStock($prodB, '1 L', null) === 1, 'Bundle sale deducted ProdB 3 -> 1');

    // Change bundle selling price AFTER purchase -> historical order stays ₹840 total items
    Bundle::update($b1Id, ['bundle_price' => 499]);
    $oBundleDetail = Order::getWithItems($oBundle['id']);
    assertTrue((float) $oBundleDetail['items'][0]['price'] === 420.0, 'Historical order preserves original bundle price ₹420');
    assertTrue(count($oBundleDetail['items'][0]['bundle_components']) === 2, 'Order attaches 2 component snapshots');

    // 6. Variant replacement & deletion protection
    echo "\n6. Variant replacement & protection\n";
    Bundle::replaceComponentVariant($b2Id, $prodB, '2 L', '2 L'); // no-op valid
    assertThrows(function () use ($b1Id, $prodA) {
        Bundle::replaceComponentVariant($b1Id, $prodA, '500 ml', '1 L');
    }, 'Rejects replacing variant with untracked 1 L variant');

    // 7. Razorpay 15-min reservation, release, expiry & paid_stock_conflict
    echo "\n7. Razorpay reservation lifecycle\n";
    // ProdB 1 L currently has 1 unit left. Pending Razorpay order for B1 (needs 1) reserves it!
    $pending1 = Order::createPending($cust, [['item_type' => 'bundle', 'bundle_id' => $b1Id, 'qty' => 1]]);
    $createdOrderIds[] = $pending1['id'];
    assertTrue(Inventory::checkStock($prodB, '1 L', null) === 0, 'Pending Razorpay order reserves last unit (available=0)');

    // Second customer cannot buy/reserve last unit while reservation is active
    assertThrows(function () use ($cust, $b1Id) {
        Order::createPending($cust, [['item_type' => 'bundle', 'bundle_id' => $b1Id, 'qty' => 1]]);
    }, 'Concurrent customer blocked from buying reserved last bundle');

    // Cancel pending releases reservation
    Order::cancelPendingPayment($pending1['id']);
    assertTrue(Inventory::checkStock($prodB, '1 L', null) === 1, 'Cancelling Razorpay checkout releases reservation (available=1)');

    // Test expiry + late payment stock conflict
    $pending2 = Order::createPending($cust, [['item_type' => 'bundle', 'bundle_id' => $b1Id, 'qty' => 1]]);
    $createdOrderIds[] = $pending2['id'];
    Order::setRazorpayOrderId($pending2['id'], 'rzp_ord_' . $suffix);

    // Force reservation expiry in DB
    $db->prepare("UPDATE stock_reservations SET expires_at = DATE_SUB(NOW(), INTERVAL 20 MINUTE) WHERE order_id = :oid")
       ->execute(['oid' => $pending2['id']]);
    assertTrue(Inventory::checkStock($prodB, '1 L', null) === 1, 'Expired reservation lazily frees unit for other shoppers');

    // Another customer buys that last unit
    $oSteal = Order::create($cust, [['item_type' => 'product', 'product_id' => $prodB, 'size' => '1 L', 'qty' => 1]]);
    $createdOrderIds[] = $oSteal['id'];
    assertTrue(Inventory::checkStock($prodB, '1 L', null) === 0, 'Stock is now physically 0');

    // Late webhook arrives for pending2
    $markRes = Order::markPaid($pending2['id'], 'pay_' . $suffix, 'sig_' . $suffix);
    assertTrue($markRes['conflict'] === true, 'Late Razorpay verification flags paid_stock_conflict cleanly');
    $p2Row = Order::getById($pending2['id']);
    assertTrue($p2Row['payment_status'] === 'paid_stock_conflict' && (int) $p2Row['stock_deducted'] === 0, 'Order saved as paid_stock_conflict with stock_deducted=0');
    assertTrue(Inventory::checkStock($prodB, '1 L', null) === 0, 'Physical stock never goes negative (remains 0)');

    // 8. Normal Razorpay markPaid + idempotency
    echo "\n8. Razorpay verification & duplicate idempotency\n";
    $pending3 = Order::createPending($cust, [['item_type' => 'product', 'product_id' => $prodA, 'size' => '500 ml', 'qty' => 2]]);
    $createdOrderIds[] = $pending3['id'];
    $m1 = Order::markPaid($pending3['id'], 'pay_ok1_' . $suffix, 'sig_ok1_' . $suffix);
    $m2 = Order::markPaid($pending3['id'], 'pay_ok1_' . $suffix, 'sig_ok1_' . $suffix);
    assertTrue($m1['ok'] === true && $m2['ok'] === true && !empty($m2['already_paid']), 'Duplicate verify/webhook is idempotent');
    assertTrue(Inventory::checkStock($prodA, '500 ml', null) === 6, 'Stock deducted once (8 -> 6)');

    // 9. Partial returns (damaged + restockable) followed by cancellation (Mandatory Correction #1)
    echo "\n9. Partial returns, damaged goods & cancellation invariant\n";
    $retOrder = Order::create($cust, [
        ['item_type' => 'product', 'product_id' => $prodB, 'size' => '2 L', 'qty' => 5], // 20 -> 15
    ]);
    $createdOrderIds[] = $retOrder['id'];
    assertTrue(Inventory::checkStock($prodB, '2 L', null) === 15, 'Bought 5 units of ProdB 2L (20 -> 15)');

    $retDetail = Order::getWithItems($retOrder['id']);
    $retItemId = (int) $retDetail['items'][0]['id'];

    // Return 1 DAMAGED -> must NOT increase stock (remains 15)
    $rKey1 = 'key1_' . $suffix;
    $rRes1 = Order::recordPartialReturn($retOrder['id'], [
        'idempotency_key' => $rKey1,
        'reason'          => 'Broken seal',
        'items'           => [['order_item_id' => $retItemId, 'qty' => 1, 'condition_type' => 'damaged']],
    ]);
    // Replay same key -> must NOT duplicate
    $rRes1Dup = Order::recordPartialReturn($retOrder['id'], [
        'idempotency_key' => $rKey1,
        'reason'          => 'Broken seal',
        'items'           => [['order_item_id' => $retItemId, 'qty' => 1, 'condition_type' => 'damaged']],
    ]);
    assertTrue($rRes1['already_processed'] === false && $rRes1Dup['already_processed'] === true, 'Return idempotency key prevents duplicate return');
    assertTrue(Inventory::checkStock($prodB, '2 L', null) === 15, 'Damaged return does NOT restock inventory (remains 15)');

    // Cancel remaining order -> MUST restore ONLY 4 remaining units (15 + 4 = 19, NEVER 20!)
    Order::transitionStatusWithStock($retOrder['id'], 'cancelled');
    assertTrue(Inventory::checkStock($prodB, '2 L', null) === 19, 'Cancelling after 1 damaged return restores ONLY 4 remaining (15 -> 19)');

    // Cancellation followed by attempted return must be blocked
    assertThrows(function () use ($retOrder, $retItemId, $suffix) {
        Order::recordPartialReturn($retOrder['id'], [
            'idempotency_key' => 'aftercancel_' . $suffix,
            'items'           => [['order_item_id' => $retItemId, 'qty' => 1, 'condition_type' => 'restockable']],
        ]);
    }, 'Cancellation followed by attempted return is blocked');

    // Repeated cancel -> must remain 19
    Order::transitionStatusWithStock($retOrder['id'], 'cancelled');
    assertTrue(Inventory::checkStock($prodB, '2 L', null) === 19, 'Repeated cancellation is idempotent (remains 19)');

    // 9b. Test Bundle component-level partial returns (multiple partial returns + over-return guard + cancel remaining)
    // First cancel $oSteal and $oBundle to replenish ProdB 1L (0 -> 1 -> 3)
    Order::transitionStatusWithStock($oSteal['id'], 'cancelled');
    Order::transitionStatusWithStock($oBundle['id'], 'cancelled');
    assertTrue(Inventory::checkStock($prodB, '1 L', null) === 3, 'Cancelling prior orders replenished ProdB 1L (0 -> 3)');

    $bRetOrder = Order::create($cust, [
        ['item_type' => 'bundle', 'bundle_id' => $b2Id, 'qty' => 1], // needs 2x ProdB 1L (3->1) and 1x ProdB 2L (19->18)
    ]);
    $createdOrderIds[] = $bRetOrder['id'];
    assertTrue(Inventory::checkStock($prodB, '1 L', null) === 1 && Inventory::checkStock($prodB, '2 L', null) === 18, 'Mega Refill deducted both variants (1L->1, 2L->18)');

    $bRetDetail = Order::getWithItems($bRetOrder['id']);
    $bItemId    = (int) $bRetDetail['items'][0]['id'];
    $bComps     = $bRetDetail['items'][0]['bundle_components'];
    $comp1L     = null;
    $comp2L     = null;
    foreach ($bComps as $c) {
        if ($c['variant_label'] === '1 L') $comp1L = $c;
        if ($c['variant_label'] === '2 L') $comp2L = $c;
    }

    // Multiple partial returns: return 1x (1L) restockable -> 1L becomes 2; return 1x (1L) damaged -> stays 2
    Order::recordPartialReturn($bRetOrder['id'], [
        'idempotency_key' => 'br1_' . $suffix,
        'reason'          => 'Partial component 1 restockable',
        'items'           => [['order_item_id' => $bItemId, 'order_bundle_item_id' => $comp1L['id'], 'qty' => 1, 'condition_type' => 'restockable']],
    ]);
    Order::recordPartialReturn($bRetOrder['id'], [
        'idempotency_key' => 'br2_' . $suffix,
        'reason'          => 'Partial component 2 damaged',
        'items'           => [['order_item_id' => $bItemId, 'order_bundle_item_id' => $comp1L['id'], 'qty' => 1, 'condition_type' => 'damaged']],
    ]);
    assertTrue(Inventory::checkStock($prodB, '1 L', null) === 2, 'Multiple partial returns: 1 restocked (+1), 1 damaged (+0) => 2');

    // Guard against returning more than purchased
    assertThrows(function () use ($bRetOrder, $bItemId, $comp1L, $suffix) {
        Order::recordPartialReturn($bRetOrder['id'], [
            'idempotency_key' => 'brover_' . $suffix,
            'items'           => [['order_item_id' => $bItemId, 'order_bundle_item_id' => $comp1L['id'], 'qty' => 1, 'condition_type' => 'restockable']],
        ]);
    }, 'Blocks returning beyond purchased component quantity');

    // Now cancel bRetOrder: 1L already had 2 returned (1 restockable + 1 damaged => 0 eligible), 2L has 1 remaining (18->19)
    Order::transitionStatusWithStock($bRetOrder['id'], 'cancelled');
    assertTrue(Inventory::checkStock($prodB, '1 L', null) === 2, 'Cancelling after returning all 1L units restores 0 for 1L (stays 2)');
    assertTrue(Inventory::checkStock($prodB, '2 L', null) === 19, 'Cancelling restores unreturned 2L component (18 -> 19)');

    // 10. Unpaid historical / failed order cancellation never restores stock + Reconciliation Invariant Check
    echo "\n10. Historical compatibility, audit ledger & DB reconciliation\n";
    // pending2 has stock_deducted=0 and status='cancelled' -> un-cancel or re-cancel must never change physical stock
    $before1L = Inventory::checkStock($prodB, '1 L', null);
    Order::transitionStatusWithStock($pending2['id'], 'cancelled');
    assertTrue(Inventory::checkStock($prodB, '1 L', null) === $before1L, 'Unpaid/conflict order never restores stock on cancellation');

    $ledgers = InventoryMovement::getRecent(['product_id' => $prodB], 20);
    assertTrue(count($ledgers) >= 5, 'Central inventory_movements ledger recorded all stock movements (' . count($ledgers) . ' rows)');

    $badNeg = (int) $db->query('SELECT COUNT(*) FROM product_variant_inventory WHERE stock < 0')->fetchColumn();
    $badOi  = (int) $db->query('SELECT COUNT(*) FROM order_items WHERE (returned_qty + cancel_restored_qty) > qty OR restocked_qty > returned_qty')->fetchColumn();
    $badObi = (int) $db->query('SELECT COUNT(*) FROM order_bundle_items WHERE (returned_qty + cancel_restored_qty) > total_qty OR restocked_qty > returned_qty')->fetchColumn();
    assertTrue($badNeg === 0 && $badOi === 0 && $badObi === 0, 'DB reconciliation invariants have zero violations');

} catch (\Throwable $e) {
    $failed++;
    $failures[] = 'Unexpected exception: ' . $e->getMessage() . ' at ' . $e->getFile() . ':' . $e->getLine();
    echo "  [ERROR] " . $e->getMessage() . "\n";
} finally {
    // Clean up all isolated test fixtures safely
    echo "\nCleaning up isolated test fixtures...\n";
    foreach (array_reverse($createdOrderIds) as $oid) {
        $db->prepare('DELETE FROM inventory_movements WHERE order_id = ?')->execute([$oid]);
        $db->prepare('DELETE FROM notifications WHERE reference_id = ?')->execute([$oid]);
        $db->prepare('DELETE FROM orders WHERE id = ?')->execute([$oid]);
    }
    foreach ($createdBundleIds as $bid) {
        $db->prepare('DELETE FROM inventory_movements WHERE bundle_id = ?')->execute([$bid]);
        $db->prepare('DELETE FROM bundles WHERE id = ?')->execute([$bid]);
    }
    foreach ($createdProductIds as $pid) {
        $db->prepare('DELETE FROM inventory_movements WHERE product_id = ?')->execute([$pid]);
        $db->prepare('DELETE FROM product_variant_inventory WHERE product_id = ?')->execute([$pid]);
        $db->prepare('DELETE FROM products WHERE id = ?')->execute([$pid]);
    }
    foreach ($createdCouponIds as $cid) {
        $db->prepare('DELETE FROM coupons WHERE id = ?')->execute([$cid]);
    }
}

echo "\nResults: {$passed} passed, {$failed} failed.\n";
exit($failed > 0 ? 1 : 0);
