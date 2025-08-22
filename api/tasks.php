<?php
header('Content-Type: application/json');
include '../db.php';

$method = $_SERVER['REQUEST_METHOD'];
$body = json_decode(file_get_contents('php://input'), true);

if ($method === 'POST') {
    $task = $body['task'] ?? $_POST['task'] ?? null;
    if (!$task) { http_response_code(400); echo json_encode(["error"=>"Task text required"]); exit; }
    $stmt = $conn->prepare("INSERT INTO tasks (task_text) VALUES (?)");
    $stmt->bind_param("s", $task);
    if ($stmt->execute()) echo json_encode(["success"=>true,"id"=>$stmt->insert_id,"task"=>$task]);
    else { http_response_code(500); echo json_encode(["error"=>$stmt->error]); }
    $stmt->close();
    exit;
}

if ($method === 'GET') {
    $res = $conn->query("SELECT id, task_text, is_done, created_at FROM tasks ORDER BY id ASC");
    $rows = [];
    while ($r = $res->fetch_assoc()) $rows[] = $r;
    echo json_encode($rows);
    exit;
}

if ($method === 'DELETE') {
    $id = $body['id'] ?? ($_POST['id'] ?? null);
    if (!$id) { http_response_code(400); echo json_encode(["error"=>"id required"]); exit; }
    $stmt = $conn->prepare("DELETE FROM tasks WHERE id = ?");
    $stmt->bind_param("i", $id);
    if ($stmt->execute()) echo json_encode(["success"=>true,"deleted_id"=>$id]);
    else { http_response_code(500); echo json_encode(["error"=>$stmt->error]); }
    $stmt->close();
    exit;
}

http_response_code(405);
echo json_encode(["error"=>"Method not allowed"]);
