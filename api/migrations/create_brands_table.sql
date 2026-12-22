-- ============================================
-- Brand Management System (Additive & Idempotent)
-- ============================================

CREATE TABLE IF NOT EXISTS `brands` (
  `id`           INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  `name`         VARCHAR(120) NOT NULL,
  `slug`         VARCHAR(120) NOT NULL,
  `tagline`      VARCHAR(200) DEFAULT NULL,
  `headline`     VARCHAR(255) DEFAULT NULL,
  `description`  TEXT DEFAULT NULL,
  `logo_url`     VARCHAR(500) DEFAULT NULL,
  `banner_image` VARCHAR(500) DEFAULT NULL,
  `theme_color`  VARCHAR(20) DEFAULT NULL,
  `status`       ENUM('active','inactive') NOT NULL DEFAULT 'active',
  `sort_order`   INT NOT NULL DEFAULT 0,
  `created_at`   TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  `updated_at`   TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY `uq_brands_slug` (`slug`),
  INDEX `idx_brands_status_sort` (`status`, `sort_order`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Seed the two existing Deepthi Living brands without touching existing products/bundles
INSERT IGNORE INTO `brands` (`name`, `slug`, `tagline`, `headline`, `description`, `banner_image`, `theme_color`, `status`, `sort_order`)
VALUES
  (
    'ORVIV',
    'orviv',
    'Home Wellness',
    'Inspired by Nature. Crafted for Life.',
    'Helping create cleaner, healthier, and more beautiful homes through thoughtfully designed products.',
    '/images/heroes/orviv-home-wellness.png',
    '#1F4D3A',
    'active',
    0
  ),
  (
    'AARVIA',
    'aarvia',
    'Personal Care',
    'Naturally You.',
    'Gentle personal care inspired by nature for everyday wellbeing.',
    '/images/heroes/aarvia-personal-care.png',
    '#F5F2EC',
    'active',
    1
  );
