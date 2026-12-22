<?php
/**
 * Bundle Controller — Public & Admin Combo Pack endpoints
 */

require_once __DIR__ . '/../models/Bundle.php';
require_once __DIR__ . '/../models/Brand.php';
require_once __DIR__ . '/../middleware/auth.php';
require_once __DIR__ . '/../helpers/upload.php';
require_once __DIR__ . '/../helpers/security.php';

class BundleController {

    public static function index(): void {
        $filters = [];
        if (!empty($_GET['category']))   $filters['category']   = sanitizeInput($_GET['category'], 50);
        if (!empty($_GET['brand']))      $filters['brand']      = sanitizeInput($_GET['brand'], 120);
        if (!empty($_GET['brand_id'])) {
            $bid = validateInt($_GET['brand_id'], 1);
            if ($bid !== null) $filters['brand_id'] = $bid;
        }
        if (!empty($_GET['bestseller'])) $filters['bestseller'] = true;
        echo json_encode(['bundles' => Bundle::getActive($filters)]);
    }

    public static function showPublic(string $slug): void {
        $bundle = Bundle::findBySlug($slug, true);
        if (!$bundle) {
            http_response_code(404);
            echo json_encode(['error' => 'Combo Pack not found']);
            return;
        }
        echo json_encode(['bundle' => $bundle]);
    }

    public static function adminIndex(): void {
        requireAuth();
        echo json_encode(['bundles' => Bundle::getAll()]);
    }

    public static function show(int $id): void {
        requireAuth();
        $bundle = Bundle::findById($id);
        if (!$bundle) {
            http_response_code(404);
            echo json_encode(['error' => 'Combo Pack not found']);
            return;
        }
        echo json_encode(['bundle' => $bundle]);
    }

    public static function store(): void {
        requireAuth();
        $input = json_decode(file_get_contents('php://input'), true);

        if (empty($input['name']) || !isset($input['bundle_price']) || !is_numeric($input['bundle_price']) || (float) $input['bundle_price'] <= 0) {
            http_response_code(400);
            echo json_encode(['error' => 'Bundle name and a positive bundle price are required.']);
            return;
        }
        if (empty($input['items']) || !is_array($input['items'])) {
            http_response_code(400);
            echo json_encode(['error' => 'Select at least one component product.']);
            return;
        }

        if (array_key_exists('brand_id', $input)) {
            $rawBid = $input['brand_id'];
            if ($rawBid === null || $rawBid === '') {
                $input['brand_id'] = null;
            } else {
                if (!Brand::hasColumnOn('bundles')) {
                    http_response_code(409);
                    echo json_encode(['error' => 'Cannot assign brand yet: database migration for bundles.brand_id has not been run on this server.']);
                    return;
                }
                $bid = validateInt($rawBid, 1);
                if ($bid === null || !Brand::findById($bid)) {
                    http_response_code(400);
                    echo json_encode(['error' => 'Invalid brand selected.']);
                    return;
                }
                $input['brand_id'] = $bid;
            }
        }

        try {
            $id = Bundle::create($input);
            echo json_encode(['success' => true, 'bundle' => Bundle::findById($id)]);
        } catch (InvalidArgumentException $e) {
            http_response_code(400);
            echo json_encode(['error' => $e->getMessage()]);
        } catch (\Throwable $e) {
            error_log('Bundle create error: ' . $e->getMessage());
            http_response_code(500);
            echo json_encode(['error' => 'Failed to create Combo Pack.']);
        }
    }

    public static function update(int $id): void {
        requireAuth();
        $existing = Bundle::findById($id);
        if (!$existing) {
            http_response_code(404);
            echo json_encode(['error' => 'Combo Pack not found']);
            return;
        }

        $input = json_decode(file_get_contents('php://input'), true);
        if (isset($input['bundle_price']) && (!is_numeric($input['bundle_price']) || (float) $input['bundle_price'] <= 0)) {
            http_response_code(400);
            echo json_encode(['error' => 'Bundle price must be a positive number.']);
            return;
        }

        if (array_key_exists('brand_id', $input)) {
            $rawBid = $input['brand_id'];
            if ($rawBid === null || $rawBid === '') {
                $input['brand_id'] = null;
            } else {
                if (!Brand::hasColumnOn('bundles')) {
                    http_response_code(409);
                    echo json_encode(['error' => 'Cannot assign brand yet: database migration for bundles.brand_id has not been run on this server.']);
                    return;
                }
                $bid = validateInt($rawBid, 1);
                if ($bid === null || !Brand::findById($bid)) {
                    http_response_code(400);
                    echo json_encode(['error' => 'Invalid brand selected.']);
                    return;
                }
                $input['brand_id'] = $bid;
            }
        }

        try {
            Bundle::update($id, $input);
            echo json_encode(['success' => true, 'bundle' => Bundle::findById($id)]);
        } catch (InvalidArgumentException $e) {
            http_response_code(400);
            echo json_encode(['error' => $e->getMessage()]);
        } catch (\Throwable $e) {
            error_log('Bundle update error: ' . $e->getMessage());
            http_response_code(500);
            echo json_encode(['error' => 'Failed to update Combo Pack.']);
        }
    }

    public static function toggle(int $id): void {
        requireAuth();
        $next = Bundle::toggleStatus($id);
        if ($next === null) {
            http_response_code(404);
            echo json_encode(['error' => 'Combo Pack not found']);
            return;
        }
        echo json_encode(['success' => true, 'status' => $next, 'bundle' => Bundle::findById($id)]);
    }

    public static function destroy(int $id): void {
        requireAuth();
        $existing = Bundle::findById($id);
        if (!$existing) {
            http_response_code(404);
            echo json_encode(['error' => 'Combo Pack not found']);
            return;
        }
        Bundle::delete($id);
        echo json_encode(['success' => true, 'message' => 'Combo Pack deleted']);
    }

    public static function replaceVariant(int $id): void {
        requireAuth();
        $input = json_decode(file_get_contents('php://input'), true);
        $productId  = isset($input['product_id']) ? (int) $input['product_id'] : 0;
        $oldVariant = $input['old_variant_label'] ?? null;
        $newVariant = $input['new_variant_label'] ?? null;

        if ($productId <= 0) {
            http_response_code(400);
            echo json_encode(['error' => 'product_id is required']);
            return;
        }

        try {
            Bundle::replaceComponentVariant($id, $productId, $oldVariant, $newVariant);
            echo json_encode(['success' => true, 'bundle' => Bundle::findById($id)]);
        } catch (InvalidArgumentException $e) {
            http_response_code(400);
            echo json_encode(['error' => $e->getMessage()]);
        } catch (\Throwable $e) {
            http_response_code(500);
            echo json_encode(['error' => 'Failed to replace variant']);
        }
    }

    public static function uploadImage(): void {
        requireAuth();
        if (empty($_FILES['image'])) {
            http_response_code(400);
            echo json_encode(['error' => 'No image file provided']);
            return;
        }

        $result = secureUploadImage(
            $_FILES['image'],
            __DIR__ . '/../uploads/bundles/',
            'bundle_'
        );

        if (!$result['ok']) {
            http_response_code(400);
            echo json_encode(['error' => $result['error']]);
            return;
        }

        echo json_encode([
            'success'  => true,
            'filename' => basename($result['path']),
            'path'     => '/api' . $result['path'],
            'url'      => '/api' . $result['path'],
        ]);
    }
}
