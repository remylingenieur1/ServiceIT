<?php

if ($_SERVER["REQUEST_METHOD"] !== "POST") {
    header("Location: contact.html");
    exit;
}

// Retrieve and clean form data
$name = trim($_POST["name"] ?? "");
$email = trim($_POST["email"] ?? "");
$message = trim($_POST["message"] ?? "");

// Validate fields
if (empty($name) || empty($email) || empty($message)) {
    exit("Please fill in all fields.");
}

if (!filter_var($email, FILTER_VALIDATE_EMAIL)) {
    exit("Please enter a valid email address.");
}

// Prevent excessively long input
if (strlen($name) > 100 || strlen($email) > 254 || strlen($message) > 5000) {
    exit("Your message is too long.");
}

// Email configuration
$recipient = "contactus.servicinfo@proton.me";
$subject = "New message from ServicInfo website";

$body = "You received a new message from your website.\n\n";
$body .= "Name: " . $name . "\n";
$body .= "Email: " . $email . "\n\n";
$body .= "Message:\n" . $message;

// Headers
$headers = "From: ServicInfo Website <contactus.servicinfo@proton.me>\r\n";
$headers .= "Reply-To: " . $email . "\r\n";
$headers .= "Content-Type: text/plain; charset=UTF-8\r\n";

// Send email
if (mail($recipient, $subject, $body, $headers)) {
    echo "Your message has been sent successfully!";
} else {
    echo "Sorry, an error occurred while sending your message.";
}

?>