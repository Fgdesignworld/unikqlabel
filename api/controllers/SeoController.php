<?php
/**
 * SEO Controller — Get/Upsert SEO records
 * Module 2: SEO Management System
 */

require_once __DIR__ . '/../models/Seo.php';
require_once __DIR__ . '/../middleware/auth.php';
require_once __DIR__ . '/../helpers/security.php';

class SeoController {

    // ─── Helpers ─────────────────────────────────────────────────────────────

    private static function ok(array $data = [], string $message = 'Success'): void {
        echo json_encode(['status' => 'success', 'message' => $message, 'data' => $data]);
    }

    private static function error(string $message, int $code = 400): void {
        http_response_code($code);
        echo json_encode(['status' => 'error', 'message' => $message, 'data' => null]);
    }

    // ─── Public ──────────────────────────────────────────────────────────────

    /**
     * GET /api/seo?page_type=home
     * GET /api/seo?page_type=product&page_id=5
     * GET /api/seo?page_type=page&page_slug=about
     */
    public static function getForPage(): void {
        $pageType = $_GET['page_type'] ?? '';
        $pageId   = (isset($_GET['page_id']) && $_GET['page_id'] !== '') ? validateInt($_GET['page_id'], 1) : null;
        $pageSlug = (isset($_GET['page_slug']) && $_GET['page_slug'] !== '') ? sanitizeInput($_GET['page_slug'], 200) : null;

        $validTypes = ['home', 'product', 'category', 'page'];
        if (!in_array($pageType, $validTypes, true)) {
            self::error('Invalid page_type');
            return;
        }

        if (isset($_GET['page_id']) && $_GET['page_id'] !== '' && $pageId === null) {
            self::error('Invalid page_id');
            return;
        }

        $seo = Seo::getForPage($pageType, $pageId, $pageSlug);
        self::ok(['seo' => $seo]);
    }

    // ─── Admin ───────────────────────────────────────────────────────────────

    /**
     * GET /api/admin/seo — All SEO records
     */
    public static function adminIndex(): void {
        requireAuth();
        $records = Seo::getAll();
        self::ok(['seo' => $records]);
    }

    /**
     * GET /api/admin/seo/{id}
     */
    public static function adminShow(int $id): void {
        requireAuth();
        $record = Seo::findById($id);
        if (!$record) {
            self::error('SEO record not found', 404);
            return;
        }
        self::ok(['seo' => $record]);
    }

    /**
     * POST /api/admin/seo — Upsert SEO record
     */
    public static function upsert(): void {
        requireAuth();

        $input = json_decode(file_get_contents('php://input'), true);
        if (!is_array($input)) {
            self::error('Invalid JSON payload');
            return;
        }

        $validTypes = ['home', 'product', 'category', 'page'];
        $pageType   = $input['page_type'] ?? '';
        if (!in_array($pageType, $validTypes, true)) {
            self::error('Invalid page_type. Must be: home, product, category, page');
            return;
        }

        $rawPageId = $input['page_id'] ?? null;
        $pageId    = ($rawPageId !== null && $rawPageId !== '') ? validateInt($rawPageId, 1) : null;
        if ($rawPageId !== null && $rawPageId !== '' && $pageId === null) {
            self::error('Invalid page_id');
            return;
        }

        $pageSlug = (isset($input['page_slug']) && trim((string) $input['page_slug']) !== '')
            ? sanitizeInput($input['page_slug'], 200)
            : null;
        if ($pageType === 'home' && $pageSlug === null) {
            $pageSlug = 'home';
        }

        $rawTitle = trim(strip_tags((string) ($input['meta_title'] ?? '')));
        if (mb_strlen($rawTitle) > 160) {
            self::error('meta_title must be 160 characters or less');
            return;
        }

        $rawDesc = trim(strip_tags((string) ($input['meta_description'] ?? '')));
        if (mb_strlen($rawDesc) > 320) {
            self::error('meta_description must be 320 characters or less');
            return;
        }

        $rawKeywords = sanitizeInput($input['meta_keywords'] ?? '', 500);
        $rawOgImage  = trim(strip_tags((string) ($input['og_image'] ?? '')));
        if ($rawOgImage !== '') {
            if (mb_strlen($rawOgImage) > 500 || !preg_match('#^(https?://|/(?!/))#i', $rawOgImage)) {
                self::error('og_image must be a valid http(s) URL or relative path starting with /');
                return;
            }
        }

        $cleanData = [
            'page_type'        => $pageType,
            'page_id'          => $pageId,
            'page_slug'        => $pageSlug,
            'meta_title'       => $rawTitle !== '' ? $rawTitle : null,
            'meta_description' => $rawDesc !== '' ? $rawDesc : null,
            'meta_keywords'    => $rawKeywords !== '' ? $rawKeywords : null,
            'og_image'         => $rawOgImage !== '' ? $rawOgImage : null,
        ];

        try {
            $id  = Seo::upsert($cleanData);
            $seo = Seo::findById($id);
            self::ok(['seo' => $seo], 'SEO saved successfully');
        } catch (Exception $e) {
            self::error('Failed to save SEO record', 500);
        }
    }

    /**
     * DELETE /api/admin/seo/{id}
     */
    public static function destroy(int $id): void {
        requireAuth();

        $record = Seo::findById($id);
        if (!$record) {
            self::error('SEO record not found', 404);
            return;
        }

        Seo::delete($id);
        self::ok([], 'SEO record deleted');
    }
}
