<?php
/**
 * Brand Model — Centralized Brand Management (ORVIV, AARVIA, and future brands)
 */

require_once __DIR__ . '/../config/database.php';

class Brand {

    private static ?bool $tableReady = null;
    private static array $colReady = [];

    /**
     * Check whether the brands table exists on the connected database.
     */
    public static function hasTable(): bool {
        if (self::$tableReady !== null) return self::$tableReady;
        try {
            $db = getDB();
            $stmt = $db->query("SHOW TABLES LIKE 'brands'");
            self::$tableReady = (bool) $stmt->fetchColumn();
        } catch (\Throwable $e) {
            self::$tableReady = false;
        }
        return self::$tableReady;
    }

    /**
     * Check whether brands table AND `<tableName>.brand_id` column both exist.
     */
    public static function hasColumnOn(string $table): bool {
        if (array_key_exists($table, self::$colReady)) return self::$colReady[$table];
        if (!self::hasTable()) {
            self::$colReady[$table] = false;
            return false;
        }
        try {
            $db = getDB();
            $stmt = $db->prepare(
                "SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS
                 WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = :tbl AND COLUMN_NAME = 'brand_id'"
            );
            $stmt->execute(['tbl' => $table]);
            self::$colReady[$table] = ((int) $stmt->fetchColumn()) > 0;
        } catch (\Throwable $e) {
            self::$colReady[$table] = false;
        }
        return self::$colReady[$table];
    }

    private static function countSelectSql(bool $activeOnly): string {
        $prodExpr = self::hasColumnOn('products')
            ? ($activeOnly
                ? "(SELECT COUNT(*) FROM products p WHERE p.brand_id = b.id AND p.status = 'active')"
                : "(SELECT COUNT(*) FROM products p WHERE p.brand_id = b.id)")
            : '0';
        $bundleExpr = self::hasColumnOn('bundles')
            ? ($activeOnly
                ? "(SELECT COUNT(*) FROM bundles bn WHERE bn.brand_id = b.id AND bn.status = 'active')"
                : "(SELECT COUNT(*) FROM bundles bn WHERE bn.brand_id = b.id)")
            : '0';
        return "b.*, {$prodExpr} AS product_count, {$bundleExpr} AS bundle_count";
    }

    public static function getActive(): array {
        if (!self::hasTable()) return [];
        $db = getDB();
        $cols = self::countSelectSql(true);
        $stmt = $db->query("
            SELECT {$cols}
            FROM brands b
            WHERE b.status = 'active'
            ORDER BY b.sort_order ASC, b.id ASC
        ");
        $rows = $stmt->fetchAll(PDO::FETCH_ASSOC);
        return array_map([self::class, 'castRow'], $rows);
    }

    public static function getAll(): array {
        if (!self::hasTable()) return [];
        $db = getDB();
        $cols = self::countSelectSql(false);
        $stmt = $db->query("
            SELECT {$cols}
            FROM brands b
            ORDER BY b.sort_order ASC, b.id ASC
        ");
        $rows = $stmt->fetchAll(PDO::FETCH_ASSOC);
        return array_map([self::class, 'castRow'], $rows);
    }

    public static function findById(int $id): ?array {
        if (!self::hasTable()) return null;
        $db = getDB();
        $cols = self::countSelectSql(false);
        $stmt = $db->prepare("
            SELECT {$cols}
            FROM brands b
            WHERE b.id = :id
            LIMIT 1
        ");
        $stmt->execute(['id' => $id]);
        $row = $stmt->fetch(PDO::FETCH_ASSOC);
        return $row ? self::castRow($row) : null;
    }

    public static function findBySlug(string $slug, bool $activeOnly = true): ?array {
        if (!self::hasTable()) return null;
        $db = getDB();
        $cols = self::countSelectSql($activeOnly);
        $sql = "
            SELECT {$cols}
            FROM brands b
            WHERE b.slug = :slug
        ";
        if ($activeOnly) {
            $sql .= " AND b.status = 'active'";
        }
        $sql .= " LIMIT 1";
        $stmt = $db->prepare($sql);
        $stmt->execute(['slug' => $slug]);
        $row = $stmt->fetch(PDO::FETCH_ASSOC);
        return $row ? self::castRow($row) : null;
    }

    public static function create(array $data): int {
        $db = getDB();
        $baseSlug = !empty($data['slug'])
            ? self::generateSlug((string) $data['slug'])
            : self::generateSlug((string) $data['name']);
        $slug = self::uniqueSlug($db, $baseSlug);

        $stmt = $db->prepare("
            INSERT INTO brands (name, slug, tagline, headline, description, logo_url, banner_image, theme_color, status, sort_order)
            VALUES (:name, :slug, :tagline, :headline, :description, :logo_url, :banner_image, :theme_color, :status, :sort_order)
        ");
        $stmt->execute([
            'name'         => $data['name'],
            'slug'         => $slug,
            'tagline'      => $data['tagline'] ?? null,
            'headline'     => $data['headline'] ?? null,
            'description'  => $data['description'] ?? null,
            'logo_url'     => $data['logo_url'] ?? null,
            'banner_image' => $data['banner_image'] ?? null,
            'theme_color'  => $data['theme_color'] ?? null,
            'status'       => $data['status'] ?? 'active',
            'sort_order'   => (int) ($data['sort_order'] ?? 0),
        ]);
        return (int) $db->lastInsertId();
    }

    public static function update(int $id, array $data): bool {
        $db = getDB();
        $fields = [];
        $params = ['id' => $id];

        $allowed = ['name', 'tagline', 'headline', 'description', 'logo_url', 'banner_image', 'theme_color', 'status', 'sort_order'];
        foreach ($allowed as $f) {
            if (array_key_exists($f, $data)) {
                $val = $data[$f];
                if ($f === 'sort_order') {
                    $val = (int) $val;
                }
                $fields[] = "`{$f}` = :{$f}";
                $params[$f] = $val;
            }
        }

        if (array_key_exists('slug', $data) && trim((string) $data['slug']) !== '') {
            $slug = self::uniqueSlug($db, self::generateSlug((string) $data['slug']), $id);
            $fields[] = '`slug` = :slug';
            $params['slug'] = $slug;
        }

        if (empty($fields)) return false;

        $stmt = $db->prepare('UPDATE brands SET ' . implode(', ', $fields) . ' WHERE id = :id');
        return $stmt->execute($params);
    }

    public static function toggleStatus(int $id): ?string {
        $db = getDB();
        $stmt = $db->prepare('SELECT status FROM brands WHERE id = :id LIMIT 1');
        $stmt->execute(['id' => $id]);
        $cur = $stmt->fetchColumn();
        if ($cur === false) return null;

        $next = $cur === 'active' ? 'inactive' : 'active';
        $db->prepare('UPDATE brands SET status = :st WHERE id = :id')->execute(['st' => $next, 'id' => $id]);
        return $next;
    }

    public static function delete(int $id): bool {
        $db = getDB();
        $stmt = $db->prepare('DELETE FROM brands WHERE id = :id');
        return $stmt->execute(['id' => $id]);
    }

    public static function generateSlug(string $name): string {
        $slug = strtolower(trim($name));
        $slug = preg_replace('/[^a-z0-9-]+/', '-', $slug);
        $slug = preg_replace('/-+/', '-', $slug);
        return trim($slug, '-') ?: 'brand';
    }

    private static function uniqueSlug(PDO $db, string $base, int $excludeId = 0): string {
        $slug = $base;
        $i = 1;
        while (true) {
            $stmt = $db->prepare('SELECT id FROM brands WHERE slug = :slug AND id != :ex LIMIT 1');
            $stmt->execute(['slug' => $slug, 'ex' => $excludeId]);
            if (!$stmt->fetchColumn()) break;
            $slug = $base . '-' . $i;
            $i++;
        }
        return $slug;
    }

    private static function castRow(array $row): array {
        $row['id']            = (int) $row['id'];
        $row['sort_order']    = (int) ($row['sort_order'] ?? 0);
        $row['product_count'] = (int) ($row['product_count'] ?? 0);
        $row['bundle_count']  = (int) ($row['bundle_count'] ?? 0);
        return $row;
    }
}
