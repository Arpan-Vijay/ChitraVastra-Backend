// emailSender.js
const nodemailer = require("nodemailer");

// Promise-based send (used by Bull)
function sendEmail(recipient, subject, html, user, pass) {
  const transporter = nodemailer.createTransport({
  service: "Gmail",
  host: "smtp.gmail.com",
  port: 465,
  secure: true,
  auth: { user: process.env.EMAIL_USER, pass: process.env.EMAIL_PASS },
});

  const mailOptions = { from: user, to: recipient, subject, html };

  return new Promise((resolve, reject) => {
    transporter.sendMail(mailOptions, function (error, info) {
      if (error) {
        console.log(error);
        reject(error);
      } else {
        console.log("Email sent: " + info.response);
        resolve(info);
      }
    });
  });
}

module.exports = { sendEmail };
