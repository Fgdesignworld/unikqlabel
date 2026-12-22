-- ============================================================
-- Deepthi Living — Product Bundles / Combo Packs & Inventory Ledger
-- Purely additive, idempotent schema definitions (MariaDB 10.4+ / MySQL 8+)
-- Executed safely via: php api/migrations/run_bundles_migration.php
-- ============================================================

-- 1. Bundles catalog
CREATE TABLE IF NOT EXISTS `bundles` (
  `id` INT(10) UNSIGNED NOT NULL AUTO_INCREMENT,
  `name` VARCHAR(200) NOT NULL,
  `slug` VARCHAR(200) NOT NULL,
  `description` TEXT DEFAULT NULL,
  `category` VARCHAR(100) NOT NULL DEFAULT 'home-wellness',
  `bundle_price` DECIMAL(10,2) NOT NULL,
  `offer_price` DECIMAL(10,2) DEFAULT NULL,
  `allow_coupons` TINYINT(1) NOT NULL DEFAULT 0,
  `image` VARCHAR(500) DEFAULT NULL,
  `gallery_images` LONGTEXT DEFAULT NULL,
  `bestseller` TINYINT(1) NOT NULL DEFAULT 0,
  `status` ENUM('active','inactive') NOT NULL DEFAULT 'active',
  `meta_title` VARCHAR(255) DEFAULT NULL,
  `meta_description` VARCHAR(500) DEFAULT NULL,
  `sort_order` INT(11) NOT NULL DEFAULT 0,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_bundles_slug` (`slug`),
  KEY `idx_bundles_status` (`status`),
  KEY `idx_bundles_category` (`category`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- 2. Bundle components (references real products + normalized variant key)
CREATE TABLE IF NOT EXISTS `bundle_items` (
  `id` INT(10) UNSIGNED NOT NULL AUTO_INCREMENT,
  `bundle_id` INT(10) UNSIGNED NOT NULL,
  `product_id` INT(10) UNSIGNED NOT NULL,
  `variant_label` VARCHAR(50) DEFAULT NULL COMMENT 'Matches products.variants_json label (NULL only for variantless products)',
  `variant_key` VARCHAR(50) GENERATED ALWAYS AS (COALESCE(LOWER(TRIM(`variant_label`)), '')) STORED,
  `quantity_required` INT(10) UNSIGNED NOT NULL DEFAULT 1,
  `display_order` INT(11) NOT NULL DEFAULT 0,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_bundle_component` (`bundle_id`, `product_id`, `variant_key`),
  KEY `idx_bundle_items_product` (`product_id`, `variant_key`),
  CONSTRAINT `fk_bi_bundle`  FOREIGN KEY (`bundle_id`)  REFERENCES `bundles` (`id`)  ON DELETE CASCADE,
  CONSTRAINT `fk_bi_product` FOREIGN KEY (`product_id`) REFERENCES `products` (`id`) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- 3. Temporary Razorpay stock reservations (15-min TTL)
CREATE TABLE IF NOT EXISTS `stock_reservations` (
  `id` INT(10) UNSIGNED NOT NULL AUTO_INCREMENT,
  `order_id` INT(10) UNSIGNED NOT NULL,
  `inventory_id` INT(11) NULL DEFAULT NULL,
  `product_id` INT(10) UNSIGNED NOT NULL,
  `variant_key` VARCHAR(50) NOT NULL DEFAULT '',
  `qty` INT(10) UNSIGNED NOT NULL,
  `status` ENUM('active','consumed','released','expired') NOT NULL DEFAULT 'active',
  `expires_at` TIMESTAMP NOT NULL,
  `released_at` TIMESTAMP NULL DEFAULT NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_res_order_inv` (`order_id`, `inventory_id`),
  KEY `idx_res_active_exp` (`inventory_id`, `status`, `expires_at`),
  CONSTRAINT `fk_sr_order` FOREIGN KEY (`order_id`)     REFERENCES `orders` (`id`)                    ON DELETE CASCADE,
  CONSTRAINT `fk_sr_inv`   FOREIGN KEY (`inventory_id`) REFERENCES `product_variant_inventory` (`id`) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- 4. Immutable bundle component snapshot per order item
CREATE TABLE IF NOT EXISTS `order_bundle_items` (
  `id` INT(10) UNSIGNED NOT NULL AUTO_INCREMENT,
  `order_item_id` INT(10) UNSIGNED NOT NULL,
  `order_id` INT(10) UNSIGNED NOT NULL,
  `bundle_id` INT(10) UNSIGNED DEFAULT NULL,
  `product_id` INT(10) UNSIGNED DEFAULT NULL,
  `product_name` VARCHAR(200) NOT NULL,
  `variant_label` VARCHAR(50) DEFAULT NULL,
  `qty_per_bundle` INT(10) UNSIGNED NOT NULL,
  `total_qty` INT(10) UNSIGNED NOT NULL,
  `unit_price` DECIMAL(10,2) NOT NULL,
  `returned_qty` INT(10) UNSIGNED NOT NULL DEFAULT 0,
  `restocked_qty` INT(10) UNSIGNED NOT NULL DEFAULT 0,
  `cancel_restored_qty` INT(10) UNSIGNED NOT NULL DEFAULT 0,
  PRIMARY KEY (`id`),
  KEY `idx_obi_order_item` (`order_item_id`),
  KEY `idx_obi_order` (`order_id`),
  CONSTRAINT `fk_obi_order_item` FOREIGN KEY (`order_item_id`) REFERENCES `order_items` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_obi_order`      FOREIGN KEY (`order_id`)      REFERENCES `orders` (`id`)      ON DELETE CASCADE,
  CONSTRAINT `fk_obi_product`    FOREIGN KEY (`product_id`)    REFERENCES `products` (`id`)    ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- 5. Partial return events & idempotency
CREATE TABLE IF NOT EXISTS `order_returns` (
  `id` INT(10) UNSIGNED NOT NULL AUTO_INCREMENT,
  `order_id` INT(10) UNSIGNED NOT NULL,
  `idempotency_key` VARCHAR(64) NOT NULL,
  `admin_id` INT(10) UNSIGNED DEFAULT NULL,
  `reason` VARCHAR(255) DEFAULT NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_return_idempotency` (`idempotency_key`),
  KEY `idx_returns_order` (`order_id`),
  CONSTRAINT `fk_or_order` FOREIGN KEY (`order_id`) REFERENCES `orders` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

CREATE TABLE IF NOT EXISTS `order_return_items` (
  `id` INT(10) UNSIGNED NOT NULL AUTO_INCREMENT,
  `return_id` INT(10) UNSIGNED NOT NULL,
  `order_item_id` INT(10) UNSIGNED NOT NULL,
  `order_bundle_item_id` INT(10) UNSIGNED DEFAULT NULL,
  `product_id` INT(10) UNSIGNED DEFAULT NULL,
  `variant_label` VARCHAR(50) DEFAULT NULL,
  `qty_returned` INT(10) UNSIGNED NOT NULL,
  `qty_restocked` INT(10) UNSIGNED NOT NULL DEFAULT 0,
  `condition_type` ENUM('restockable','damaged') NOT NULL DEFAULT 'restockable',
  PRIMARY KEY (`id`),
  CONSTRAINT `fk_ori_return`     FOREIGN KEY (`return_id`)            REFERENCES `order_returns` (`id`)      ON DELETE CASCADE,
  CONSTRAINT `fk_ori_order_item` FOREIGN KEY (`order_item_id`)        REFERENCES `order_items` (`id`)        ON DELETE CASCADE,
  CONSTRAINT `fk_ori_bundle_it`  FOREIGN KEY (`order_bundle_item_id`) REFERENCES `order_bundle_items` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;

-- 6. Immutable stock audit ledger
CREATE TABLE IF NOT EXISTS `inventory_movements` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `product_id` INT(10) UNSIGNED NOT NULL,
  `variant_label` VARCHAR(50) DEFAULT NULL,
  `qty_delta` INT(11) NOT NULL,
  `stock_before` INT(11) NOT NULL,
  `stock_after` INT(11) NOT NULL,
  `movement_type` ENUM('sale','bundle_sale','cancel_restore','return_received','manual_increase','manual_decrease','correction') NOT NULL,
  `order_id` INT(10) UNSIGNED DEFAULT NULL,
  `bundle_id` INT(10) UNSIGNED DEFAULT NULL,
  `return_id` INT(10) UNSIGNED DEFAULT NULL,
  `admin_id` INT(10) UNSIGNED DEFAULT NULL,
  `reason` VARCHAR(255) DEFAULT NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_im_product` (`product_id`, `created_at`),
  KEY `idx_im_order` (`order_id`),
  KEY `idx_im_type` (`movement_type`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_general_ci;
