<?php
/**
 * Safe, Idempotent Migration + Historical Order Backfill for Product Bundles
 *
 * Usage:
 *   php api/migrations/run_bundles_migration.php --dry-run   (Read-only inspection)
 *   php api/migrations/run_bundles_migration.php --apply     (Execute DDL + backfill + reconciliation)
 */

if (php_sapi_name() !== 'cli') {
    http_response_code(403);
    exit('CLI only');
}

require_once __DIR__ . '/../config/database.php';

$mode = $argv[1] ?? '--dry-run';
if (!in_array($mode, ['--dry-run', '--apply'], true)) {
    fwrite(STDERR, "Usage: php run_bundles_migration.php [--dry-run|--apply]\n");
    exit(1);
}

$db = getDB();

/**
 * Classify every existing order safely without relying on payment_status alone.
 */
function classifyOrders(PDO $db): array {
    $sql = "
        SELECT
            o.id,
            o.invoice_number,
            o.status,
            o.payment_status,
            o.updated_at,
            o.created_at,
            SUM(CASE WHEN oi.product_id IS NOT NULL AND EXISTS (
                SELECT 1 FROM product_variant_inventory pvi WHERE pvi.product_id = oi.product_id
            ) THEN 1 ELSE 0 END) AS tracked_items
        FROM orders o
        LEFT JOIN order_items oi ON oi.order_id = o.id
        GROUP BY o.id
        ORDER BY o.id ASC
    ";
    $rows = $db->query($sql)->fetchAll(PDO::FETCH_ASSOC);

    $buckets = [
        'no_deduct_unpaid'        => [],
        'no_deduct_untracked'     => [],
        'deducted_and_restored'   => [],
        'deducted_not_restored'   => [],
    ];

    foreach ($rows as $r) {
        $ps = $r['payment_status'];
        $tracked = (int) $r['tracked_items'];
        if (in_array($ps, ['pending', 'failed'], true)) {
            $buckets['no_deduct_unpaid'][] = $r;
        } elseif ($tracked === 0) {
            $buckets['no_deduct_untracked'][] = $r;
        } elseif ($r['status'] === 'cancelled') {
            $buckets['deducted_and_restored'][] = $r;
        } else {
            $buckets['deducted_not_restored'][] = $r;
        }
    }
    return $buckets;
}

function columnExists(PDO $db, string $table, string $column): bool {
    $stmt = $db->prepare("
        SELECT 1 FROM information_schema.COLUMNS
        WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = :t AND COLUMN_NAME = :c
        LIMIT 1
    ");
    $stmt->execute(['t' => $table, 'c' => $column]);
    return (bool) $stmt->fetchColumn();
}

function constraintExists(PDO $db, string $table, string $constraint): bool {
    $stmt = $db->prepare("
        SELECT 1 FROM information_schema.TABLE_CONSTRAINTS
        WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = :t AND CONSTRAINT_NAME = :c
        LIMIT 1
    ");
    $stmt->execute(['t' => $table, 'c' => $constraint]);
    return (bool) $stmt->fetchColumn();
}

function indexExists(PDO $db, string $table, string $index): bool {
    $stmt = $db->prepare("
        SELECT 1 FROM information_schema.STATISTICS
        WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = :t AND INDEX_NAME = :i
        LIMIT 1
    ");
    $stmt->execute(['t' => $table, 'i' => $index]);
    return (bool) $stmt->fetchColumn();
}

echo "=== DRY-RUN HISTORICAL ORDER BACKFILL CLASSIFICATION ===\n";
$buckets = classifyOrders($db);
foreach ($buckets as $k => $list) {
    echo sprintf("  %-26s : %d\n", $k, count($list));
}

$orphans = $db->query("
    SELECT COUNT(*) AS row_cnt, COALESCE(SUM(pvi.stock), 0) AS total_units
    FROM product_variant_inventory pvi
    LEFT JOIN products p ON p.id = pvi.product_id
    WHERE p.id IS NULL
")->fetch(PDO::FETCH_ASSOC);
echo "  orphan_inventory_rows      : {$orphans['row_cnt']} (units: {$orphans['total_units']}) [preserved untouched]\n";

if ($mode === '--dry-run') {
    echo "\n[DRY-RUN] No schema or data changes were applied.\n";
    exit(0);
}

echo "\n=== APPLYING SCHEMA MIGRATION ===\n";
$sqlFile = file_get_contents(__DIR__ . '/create_bundles_and_ledger.sql');
// Strip single-line comments before splitting statements
$lines = array_filter(
    explode("\n", $sqlFile),
    fn($line) => strpos(ltrim($line), '--') !== 0
);
$statements = array_filter(array_map('trim', explode(';', implode("\n", $lines))));
foreach ($statements as $stmt) {
    if ($stmt !== '') {
        $db->exec($stmt);
    }
}
echo "[OK] Core tables ensured (bundles, bundle_items, stock_reservations, order_bundle_items, order_returns, order_return_items, inventory_movements).\n";

// Extend orders safely
$db->exec("ALTER TABLE `orders` MODIFY COLUMN `payment_status` ENUM('pending','paid','failed','refunded','paid_stock_conflict') DEFAULT NULL");
if (!columnExists($db, 'orders', 'stock_deducted')) {
    $db->exec("ALTER TABLE `orders` ADD COLUMN `stock_deducted` TINYINT(1) NOT NULL DEFAULT 0 AFTER `payment_status`");
}
if (!columnExists($db, 'orders', 'cancel_restored_at')) {
    $db->exec("ALTER TABLE `orders` ADD COLUMN `cancel_restored_at` TIMESTAMP NULL DEFAULT NULL AFTER `stock_deducted`");
}
echo "[OK] orders columns ensured.\n";

// Extend order_items safely
if (!columnExists($db, 'order_items', 'item_type')) {
    $db->exec("ALTER TABLE `order_items` ADD COLUMN `item_type` ENUM('product','bundle') NOT NULL DEFAULT 'product' AFTER `order_id`");
}
if (!columnExists($db, 'order_items', 'bundle_id')) {
    $db->exec("ALTER TABLE `order_items` ADD COLUMN `bundle_id` INT(10) UNSIGNED NULL DEFAULT NULL AFTER `product_id`");
}
if (!columnExists($db, 'order_items', 'returned_qty')) {
    $db->exec("ALTER TABLE `order_items` ADD COLUMN `returned_qty` INT(10) UNSIGNED NOT NULL DEFAULT 0 AFTER `qty`");
}
if (!columnExists($db, 'order_items', 'restocked_qty')) {
    $db->exec("ALTER TABLE `order_items` ADD COLUMN `restocked_qty` INT(10) UNSIGNED NOT NULL DEFAULT 0 AFTER `returned_qty`");
}
if (!columnExists($db, 'order_items', 'cancel_restored_qty')) {
    $db->exec("ALTER TABLE `order_items` ADD COLUMN `cancel_restored_qty` INT(10) UNSIGNED NOT NULL DEFAULT 0 AFTER `restocked_qty`");
}
if (!indexExists($db, 'order_items', 'idx_oi_bundle_id')) {
    $db->exec("ALTER TABLE `order_items` ADD KEY `idx_oi_bundle_id` (`bundle_id`)");
}
if (!constraintExists($db, 'order_items', 'fk_oi_bundle')) {
    $db->exec("ALTER TABLE `order_items` ADD CONSTRAINT `fk_oi_bundle` FOREIGN KEY (`bundle_id`) REFERENCES `bundles` (`id`) ON DELETE SET NULL");
}
echo "[OK] order_items columns & FK ensured.\n";

// One-time historical backfill gated by settings flag
$flagStmt = $db->prepare("SELECT setting_value FROM settings WHERE setting_key = 'bundles_v1_backfilled' LIMIT 1");
$flagStmt->execute();
$alreadyBackfilled = $flagStmt->fetchColumn() === '1';

if ($alreadyBackfilled) {
    echo "[SKIP] Historical order backfill already applied previously.\n";
} else {
    $db->beginTransaction();
    try {
        $markDeducted = $db->prepare("UPDATE orders SET stock_deducted = 1, cancel_restored_at = NULL WHERE id = :id");
        foreach ($buckets['deducted_not_restored'] as $o) {
            $markDeducted->execute(['id' => $o['id']]);
        }

        $markRestored = $db->prepare("UPDATE orders SET stock_deducted = 1, cancel_restored_at = :ts WHERE id = :id");
        $markItemsRestored = $db->prepare("
            UPDATE order_items oi
            SET oi.cancel_restored_qty = oi.qty
            WHERE oi.order_id = :oid
              AND oi.product_id IS NOT NULL
              AND EXISTS (SELECT 1 FROM product_variant_inventory pvi WHERE pvi.product_id = oi.product_id)
        ");
        foreach ($buckets['deducted_and_restored'] as $o) {
            $ts = $o['updated_at'] ?: $o['created_at'];
            $markRestored->execute(['id' => $o['id'], 'ts' => $ts]);
            $markItemsRestored->execute(['oid' => $o['id']]);
        }

        $insFlag = $db->prepare("
            INSERT INTO settings (setting_key, setting_value, setting_group)
            VALUES ('bundles_v1_backfilled', '1', 'system')
            ON DUPLICATE KEY UPDATE setting_value = '1'
        ");
        $insFlag->execute();

        $db->commit();
        echo "[OK] Historical backfill complete (deducted_not_restored=" . count($buckets['deducted_not_restored'])
            . ", deducted_and_restored=" . count($buckets['deducted_and_restored']) . ").\n";
    } catch (\Throwable $e) {
        $db->rollBack();
        fwrite(STDERR, "[FAIL] Backfill rolled back: " . $e->getMessage() . "\n");
        exit(1);
    }
}

echo "\n=== POST-MIGRATION RECONCILIATION CHECKS ===\n";
$c1 = (int) $db->query("SELECT COUNT(*) FROM orders WHERE payment_status IN ('pending','failed') AND stock_deducted = 1")->fetchColumn();
$c2 = (int) $db->query("SELECT COUNT(*) FROM order_items WHERE (returned_qty + cancel_restored_qty) > qty OR restocked_qty > returned_qty")->fetchColumn();
$c3 = (int) $db->query("SELECT COUNT(*) FROM product_variant_inventory WHERE stock < 0")->fetchColumn();
echo "  unpaid_marked_deducted   : $c1 (expected 0)\n";
echo "  order_item_qty_violations: $c2 (expected 0)\n";
echo "  negative_stock_rows      : $c3 (expected 0)\n";

if ($c1 + $c2 + $c3 > 0) {
    fwrite(STDERR, "[FAIL] Reconciliation check failed!\n");
    exit(1);
}
echo "[OK] All reconciliation checks passed.\n";
