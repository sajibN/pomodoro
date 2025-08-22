<?php
header('Content-Type: application/json');
include '../db.php';
$method = $_SERVER['REQUEST_METHOD'];
$body = json_decode(file_get_contents('php://input'), true);

if ($method === 'POST') {
    $pom = isset($body['pomodoro']) ? (int)$body['pomodoro'] : null;
    $short = isset($body['short']) ? (int)$body['short'] : null;
    $long = isset($body['long']) ? (int)$body['long'] : null;
    if (!$pom || !$short || !$long) { http_response_code(400); echo json_encode(["error"=>"Invalid settings"]); exit; }
    $conn->begin_transaction();
    $conn->query("TRUNCATE TABLE settings");
    $stmt = $conn->prepare("INSERT INTO settings (pomodoro, short_break, long_break) VALUES (?, ?, ?)");
    $stmt->bind_param("iii", $pom, $short, $long);
    if ($stmt->execute()) { $conn->commit(); echo json_encode(["success"=>true]); }
    else { $conn->rollback(); http_response_code(500); echo json_encode(["error"=>$stmt->error]); }
    $stmt->close();
    exit;
}

if ($method === 'GET') {
    $res = $conn->query("SELECT pomodoro, short_break AS short, long_break AS long FROM settings LIMIT 1");
    $settings = $res->fetch_assoc();
    if (!$settings) $settings = ["pomodoro"=>25,"short"=>5,"long"=>15];
    echo json_encode($settings);
    exit;
}

http_response_code(405);
echo json_encode(["error"=>"Method not allowed"]);
