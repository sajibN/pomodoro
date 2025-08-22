<?php
header('Content-Type: application/json');
include '../db.php';
$method = $_SERVER['REQUEST_METHOD'];
$body = json_decode(file_get_contents('php://input'), true);

if ($method === 'POST') {
    $time = $body['time'] ?? ($_POST['time'] ?? null);
    if (!$time) $time = date('H:i:s');
    $tobj = DateTime::createFromFormat('H:i:s', $time) ?: DateTime::createFromFormat('H:i', $time);
    if ($tobj) $time = $tobj->format('H:i:s'); else $time = date('H:i:s');
    $stmt = $conn->prepare("INSERT INTO sessions (session_time) VALUES (?)");
    $stmt->bind_param("s", $time);
    if ($stmt->execute()) echo json_encode(["success"=>true,"id"=>$stmt->insert_id,"time"=>$time]);
    else { http_response_code(500); echo json_encode(["error"=>$stmt->error]); }
    $stmt->close();
    exit;
}

if ($method === 'GET') {
    $res = $conn->query("SELECT id, session_time, created_at FROM sessions ORDER BY id DESC");
    $rows = [];
    while ($r = $res->fetch_assoc()) $rows[] = $r;
    echo json_encode($rows);
    exit;
}

http_response_code(405);
echo json_encode(["error"=>"Method not allowed"]);
