<?php
/**
 * Brand Controller — Public & Admin CRUD for Brands
 */

require_once __DIR__ . '/../models/Brand.php';
require_once __DIR__ . '/../models/Product.php';
require_once __DIR__ . '/../models/Bundle.php';
require_once __DIR__ . '/../models/Inventory.php';
require_once __DIR__ . '/../middleware/auth.php';
require_once __DIR__ . '/../helpers/upload.php';
require_once __DIR__ . '/../helpers/security.php';

class BrandController {

    private static function ok(array $data = [], string $message = 'Success'): void {
        echo json_encode(['status' => 'success', 'message' => $message, 'data' => $data]);
    }

    private static function error(string $message, int $code = 400): void {
        http_response_code($code);
        echo json_encode(['status' => 'error', 'message' => $message, 'data' => null]);
    }

    private static function sanitizePayload(array $input, bool $isCreate = false): array {
        $out = [];

        if ($isCreate || array_key_exists('name', $input)) {
            $name = sanitizeInput($input['name'] ?? '', 120);
            if ($name === '') {
                throw new InvalidArgumentException('Brand name is required.');
            }
            $out['name'] = $name;
        }

        if (array_key_exists('slug', $input)) {
            $slug = sanitizeInput($input['slug'] ?? '', 120);
            if ($slug !== '') {
                $out['slug'] = Brand::generateSlug($slug);
            }
        }

        if (array_key_exists('tagline', $input)) {
            $v = sanitizeInput($input['tagline'] ?? '', 200);
            $out['tagline'] = $v !== '' ? $v : null;
        }

        if (array_key_exists('headline', $input)) {
            $v = sanitizeInput($input['headline'] ?? '', 255);
            $out['headline'] = $v !== '' ? $v : null;
        }

        if (array_key_exists('description', $input)) {
            $v = sanitizeInput($input['description'] ?? '', 2000);
            $out['description'] = $v !== '' ? $v : null;
        }

        foreach (['logo_url', 'banner_image'] as $imgKey) {
            if (array_key_exists($imgKey, $input)) {
                $url = trim(strip_tags((string) ($input[$imgKey] ?? '')));
                if ($url !== '') {
                    if (mb_strlen($url) > 500 || !preg_match('#^(https?://|/(?!/))#i', $url)) {
                        throw new InvalidArgumentException("{$imgKey} must be a valid URL or / path.");
                    }
                    $out[$imgKey] = $url;
                } else {
                    $out[$imgKey] = null;
                }
            }
        }

        if (array_key_exists('theme_color', $input)) {
            $tc = trim((string) ($input['theme_color'] ?? ''));
            if ($tc !== '') {
                if (!preg_match('/^#[0-9a-fA-F]{3,8}$/', $tc)) {
                    throw new InvalidArgumentException('theme_color must be a valid hex color (e.g. #1F4D3A).');
                }
                $out['theme_color'] = $tc;
            } else {
                $out['theme_color'] = null;
            }
        }

        if (array_key_exists('status', $input)) {
            $st = (string) $input['status'];
            if (!in_array($st, ['active', 'inactive'], true)) {
                throw new InvalidArgumentException('Status must be active or inactive.');
            }
            $out['status'] = $st;
        }

        if (array_key_exists('sort_order', $input)) {
            $out['sort_order'] = (int) ($input['sort_order'] ?? 0);
        }

        return $out;
    }

    // ─── Public ──────────────────────────────────────────────────────────────

    /**
     * GET /api/brands — Active brands
     */
    public static function index(): void {
        try {
            $brands = Brand::getActive();
            self::ok(['brands' => $brands]);
        } catch (\Throwable $e) {
            error_log('Brand index error: ' . $e->getMessage());
            self::ok(['brands' => []]);
        }
    }

    /**
     * GET /api/brands/{slug} — Brand details + active products & combo packs
     */
    public static function showPublic(string $slug): void {
        $brand = Brand::findBySlug(sanitizeInput($slug, 120), true);
        if (!$brand) {
            self::error('Brand not found', 404);
            return;
        }

        $products       = Product::getActive(['brand_id' => (int) $brand['id']]);
        $stockSummary   = Inventory::getAllStockSummary();
        $allVariantRows = Inventory::getAllInventoryRows();

        foreach ($products as &$p) {
            $p['gallery_images']      = !empty($p['gallery_images']) ? json_decode($p['gallery_images'], true) : null;
            $p['variants']            = !empty($p['variants']) ? json_decode($p['variants'], true) : null;
            $p['variants_json']       = !empty($p['variants_json']) ? json_decode($p['variants_json'], true) : null;
            $p['color_variants_json'] = !empty($p['color_variants_json']) ? json_decode($p['color_variants_json'], true) : null;
            $p['bestseller']          = (bool) ($p['bestseller'] ?? false);
            $p['price']               = (float) $p['price'];
            $p['discount_price']      = isset($p['discount_price']) && $p['discount_price'] !== null ? (float) $p['discount_price'] : null;
            $p['rating']              = (float) ($p['rating'] ?? 0);
            $p['brand_id']            = isset($p['brand_id']) && $p['brand_id'] !== null ? (int) $p['brand_id'] : null;

            $pid   = (int) $p['id'];
            $stats = $stockSummary[$pid] ?? null;
            $p['total_stock']       = $stats !== null ? $stats['total_stock'] : null;
            $p['variant_inventory'] = $allVariantRows[$pid] ?? null;
        }
        unset($p);

        $bundles = Bundle::getActive(['brand_id' => (int) $brand['id']]);

        self::ok([
            'brand'    => $brand,
            'products' => $products,
            'bundles'  => $bundles,
        ]);
    }

    // ─── Admin ───────────────────────────────────────────────────────────────

    /**
     * GET /api/admin/brands
     */
    public static function adminIndex(): void {
        requireAuth();
        try {
            self::ok(['brands' => Brand::getAll()]);
        } catch (\Throwable $e) {
            error_log('Brand adminIndex error: ' . $e->getMessage());
            self::error('Failed to load brands. Ensure the brands migration has been executed.', 500);
        }
    }

    /**
     * GET /api/admin/brands/{id}
     */
    public static function adminShow(int $id): void {
        requireAuth();
        $brand = Brand::findById($id);
        if (!$brand) {
            self::error('Brand not found', 404);
            return;
        }
        self::ok(['brand' => $brand]);
    }

    /**
     * POST /api/admin/brands
     */
    public static function store(): void {
        requireAuth();
        $input = json_decode(file_get_contents('php://input'), true);
        if (!is_array($input)) {
            self::error('Invalid JSON payload');
            return;
        }

        try {
            $clean = self::sanitizePayload($input, true);
            $id    = Brand::create($clean);
            self::ok(['brand' => Brand::findById($id)], 'Brand created successfully');
        } catch (InvalidArgumentException $e) {
            self::error($e->getMessage(), 400);
        } catch (Exception $e) {
            self::error('Failed to create brand', 500);
        }
    }

    /**
     * PUT /api/admin/brands/{id}
     */
    public static function update(int $id): void {
        requireAuth();
        $existing = Brand::findById($id);
        if (!$existing) {
            self::error('Brand not found', 404);
            return;
        }

        $input = json_decode(file_get_contents('php://input'), true);
        if (!is_array($input)) {
            self::error('Invalid JSON payload');
            return;
        }

        try {
            $clean = self::sanitizePayload($input, false);
            Brand::update($id, $clean);
            self::ok(['brand' => Brand::findById($id)], 'Brand updated successfully');
        } catch (InvalidArgumentException $e) {
            self::error($e->getMessage(), 400);
        } catch (Exception $e) {
            self::error('Failed to update brand', 500);
        }
    }

    /**
     * PUT /api/admin/brands/{id}/toggle
     */
    public static function toggle(int $id): void {
        requireAuth();
        $next = Brand::toggleStatus($id);
        if ($next === null) {
            self::error('Brand not found', 404);
            return;
        }
        self::ok(['status' => $next, 'brand' => Brand::findById($id)], "Brand set to {$next}");
    }

    /**
     * DELETE /api/admin/brands/{id}
     */
    public static function destroy(int $id): void {
        requireAuth();
        $existing = Brand::findById($id);
        if (!$existing) {
            self::error('Brand not found', 404);
            return;
        }

        try {
            Brand::delete($id);
            self::ok([], 'Brand deleted successfully');
        } catch (Exception $e) {
            self::error('Failed to delete brand', 500);
        }
    }

    /**
     * POST /api/admin/brands/upload-image
     */
    public static function uploadImage(): void {
        requireAuth();
        if (empty($_FILES['image'])) {
            self::error('No image file provided');
            return;
        }

        $result = secureUploadImage(
            $_FILES['image'],
            __DIR__ . '/../uploads/brands/',
            'brand_'
        );

        if (!$result['ok']) {
            self::error($result['error']);
            return;
        }

        self::ok(['url' => '/api' . $result['path']], 'Image uploaded successfully');
    }
}
