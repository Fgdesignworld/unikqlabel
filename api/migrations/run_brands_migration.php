<?php
/**
 * Additive Idempotent Migration: Brand Management System
 * Creates `brands` table, seeds ORVIV and AARVIA, and adds nullable `brand_id`
 * foreign keys to `products` and `bundles`. Existing products/bundles remain
 * unassigned (`brand_id = NULL`) as requested.
 */

if (php_sapi_name() !== 'cli') {
    http_response_code(403);
    exit('CLI only');
}

require_once __DIR__ . '/../config/database.php';

$db = getDB();

$columnExists = function (string $table, string $column) use ($db): bool {
    $stmt = $db->prepare(
        'SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS
         WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = :tbl AND COLUMN_NAME = :col'
    );
    $stmt->execute(['tbl' => $table, 'col' => $column]);
    return (int) $stmt->fetchColumn() > 0;
};

$indexExists = function (string $table, string $index) use ($db): bool {
    $stmt = $db->prepare(
        'SELECT COUNT(*) FROM INFORMATION_SCHEMA.STATISTICS
         WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = :tbl AND INDEX_NAME = :idx'
    );
    $stmt->execute(['tbl' => $table, 'idx' => $index]);
    return (int) $stmt->fetchColumn() > 0;
};

$fkExists = function (string $table, string $fk) use ($db): bool {
    $stmt = $db->prepare(
        'SELECT COUNT(*) FROM INFORMATION_SCHEMA.TABLE_CONSTRAINTS
         WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = :tbl AND CONSTRAINT_NAME = :fk AND CONSTRAINT_TYPE = "FOREIGN KEY"'
    );
    $stmt->execute(['tbl' => $table, 'fk' => $fk]);
    return (int) $stmt->fetchColumn() > 0;
};

echo "[1/4] Creating brands table & seeding ORVIV / AARVIA...\n";
$sql = file_get_contents(__DIR__ . '/create_brands_table.sql');
$db->exec($sql);

echo "[2/4] Adding nullable brand_id to products...\n";
if (!$columnExists('products', 'brand_id')) {
    $db->exec('ALTER TABLE `products` ADD COLUMN `brand_id` INT UNSIGNED DEFAULT NULL AFTER `category_id`');
}
if (!$indexExists('products', 'idx_products_brand_id')) {
    $db->exec('ALTER TABLE `products` ADD INDEX `idx_products_brand_id` (`brand_id`)');
}
if (!$fkExists('products', 'fk_products_brand')) {
    $db->exec('ALTER TABLE `products` ADD CONSTRAINT `fk_products_brand` FOREIGN KEY (`brand_id`) REFERENCES `brands`(`id`) ON DELETE SET NULL');
}

echo "[3/4] Adding nullable brand_id to bundles...\n";
if (!$columnExists('bundles', 'brand_id')) {
    $db->exec('ALTER TABLE `bundles` ADD COLUMN `brand_id` INT UNSIGNED DEFAULT NULL AFTER `category`');
}
if (!$indexExists('bundles', 'idx_bundles_brand_id')) {
    $db->exec('ALTER TABLE `bundles` ADD INDEX `idx_bundles_brand_id` (`brand_id`)');
}
if (!$fkExists('bundles', 'fk_bundles_brand')) {
    $db->exec('ALTER TABLE `bundles` ADD CONSTRAINT `fk_bundles_brand` FOREIGN KEY (`brand_id`) REFERENCES `brands`(`id`) ON DELETE SET NULL');
}

echo "[4/4] Verifying counts (existing products/bundles must remain unassigned)...\n";
$brands = $db->query('SELECT id, name, slug, status FROM brands ORDER BY sort_order, id')->fetchAll(PDO::FETCH_ASSOC);
$prodAssigned = (int) $db->query('SELECT COUNT(*) FROM products WHERE brand_id IS NOT NULL')->fetchColumn();
$bundleAssigned = (int) $db->query('SELECT COUNT(*) FROM bundles WHERE brand_id IS NOT NULL')->fetchColumn();

echo "Brands seeded: " . json_encode($brands) . "\n";
echo "Products assigned: {$prodAssigned} (expected 0 on initial run)\n";
echo "Bundles assigned: {$bundleAssigned} (expected 0 on initial run)\n";
echo "MIGRATION_COMPLETE\n";
