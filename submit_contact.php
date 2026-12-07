<?php

use PHPMailer\PHPMailer\PHPMailer;
use PHPMailer\PHPMailer\Exception;

require __DIR__ . '/vendor/autoload.php';

if ($_SERVER["REQUEST_METHOD"] !== "POST") {
    header("Location: contact.html");
    exit;
}

$name = trim($_POST["name"] ?? "");
$email = trim($_POST["email"] ?? "");
$message = trim($_POST["message"] ?? "");

if (
    empty($name) ||
    empty($email) ||
    empty($message) ||
    !filter_var($email, FILTER_VALIDATE_EMAIL)
) {
    exit("Invalid form data.");
}

$mail = new PHPMailer(true);

try {
    $mail->isSMTP();

    // Proton Mail Bridge settings
    $mail->Host = '127.0.0.1';
    $mail->SMTPAuth = true;
    $mail->Username = 'YOUR_BRIDGE_USERNAME';
    $mail->Password = 'YOUR_BRIDGE_PASSWORD';
    $mail->SMTPSecure = PHPMailer::ENCRYPTION_STARTTLS;
    $mail->Port = 1025;

    $mail->setFrom(
        'contactus.servicinfo@proton.me',
        'ServicInfo Website'
    );

    $mail->addAddress('contactus.servicinfo@proton.me');
    $mail->addReplyTo($email, $name);

    $mail->CharSet = 'UTF-8';
    $mail->Subject = 'New message from ServicInfo';

    $mail->Body =
        "Name: $name\n" .
        "Email: $email\n\n" .
        "Message:\n$message";

    $mail->send();

    echo "Your message has been sent successfully!";

} catch (Exception $e) {
    error_log("Mail error: " . $mail->ErrorInfo);
    echo "Sorry, your message could not be sent. Please try again later.";
}