<?php
/**
 * InventoryMovement Model — Immutable stock audit ledger
 */

require_once __DIR__ . '/../config/database.php';

class InventoryMovement {

    public static function record(PDO $db, array $data): int {
        $stmt = $db->prepare("
            INSERT INTO inventory_movements
                (product_id, variant_label, qty_delta, stock_before, stock_after,
                 movement_type, order_id, bundle_id, return_id, admin_id, reason)
            VALUES
                (:product_id, :variant_label, :qty_delta, :stock_before, :stock_after,
                 :movement_type, :order_id, :bundle_id, :return_id, :admin_id, :reason)
        ");

        $stmt->execute([
            'product_id'    => (int) $data['product_id'],
            'variant_label' => isset($data['variant_label']) && trim((string) $data['variant_label']) !== ''
                ? trim((string) $data['variant_label'])
                : null,
            'qty_delta'     => (int) $data['qty_delta'],
            'stock_before'  => (int) $data['stock_before'],
            'stock_after'   => (int) $data['stock_after'],
            'movement_type' => $data['movement_type'],
            'order_id'      => isset($data['order_id']) ? (int) $data['order_id'] : null,
            'bundle_id'     => isset($data['bundle_id']) ? (int) $data['bundle_id'] : null,
            'return_id'     => isset($data['return_id']) ? (int) $data['return_id'] : null,
            'admin_id'      => isset($data['admin_id']) ? (int) $data['admin_id'] : null,
            'reason'        => isset($data['reason']) ? mb_substr(trim((string) $data['reason']), 0, 255) : null,
        ]);

        return (int) $db->lastInsertId();
    }

    public static function getRecent(array $filters = [], int $limit = 100): array {
        $db = getDB();
        $where = [];
        $params = [];

        if (!empty($filters['product_id'])) {
            $where[] = 'im.product_id = :product_id';
            $params[':product_id'] = (int) $filters['product_id'];
        }
        if (!empty($filters['movement_type'])) {
            $where[] = 'im.movement_type = :movement_type';
            $params[':movement_type'] = $filters['movement_type'];
        }
        if (!empty($filters['order_id'])) {
            $where[] = 'im.order_id = :order_id';
            $params[':order_id'] = (int) $filters['order_id'];
        }

        $whereSql = $where ? ('WHERE ' . implode(' AND ', $where)) : '';
        $limit = max(1, min(500, $limit));

        $sql = "
            SELECT im.*,
                   p.name AS product_name,
                   o.invoice_number,
                   b.name AS bundle_name
            FROM inventory_movements im
            LEFT JOIN products p ON p.id = im.product_id
            LEFT JOIN orders   o ON o.id = im.order_id
            LEFT JOIN bundles  b ON b.id = im.bundle_id
            {$whereSql}
            ORDER BY im.id DESC
            LIMIT :lim
        ";
        $stmt = $db->prepare($sql);
        foreach ($params as $k => $v) {
            $stmt->bindValue($k, $v);
        }
        $stmt->bindValue(':lim', $limit, PDO::PARAM_INT);
        $stmt->execute();

        $rows = $stmt->fetchAll(PDO::FETCH_ASSOC);
        foreach ($rows as &$r) {
            $r['id']           = (int) $r['id'];
            $r['product_id']   = (int) $r['product_id'];
            $r['qty_delta']    = (int) $r['qty_delta'];
            $r['stock_before'] = (int) $r['stock_before'];
            $r['stock_after']  = (int) $r['stock_after'];
            $r['order_id']     = $r['order_id']  !== null ? (int) $r['order_id']  : null;
            $r['bundle_id']    = $r['bundle_id'] !== null ? (int) $r['bundle_id'] : null;
            $r['return_id']    = $r['return_id'] !== null ? (int) $r['return_id'] : null;
        }
        return $rows;
    }
}
