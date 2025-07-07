const nodeoutlook = require("nodejs-nodemailer-outlook");
const nodemailer = require('nodemailer');

function sendEmail(recipient, subject, content, user, pass) {
var transporter = nodemailer.createTransport({
  service: 'Gmail',
  host: "smtp.gmail.com",
  port: 465,
  secure: true,
  auth: {
    user: user,
    pass: pass
  }
});

var mailOptions = {
  from: user,
  to: recipient,
  subject: subject,
  html: content
};


transporter.sendMail(mailOptions, function(error, info){
  if (error) {
    console.log(error);
  } else {
    console.log('Email sent: ' + info.response);
  }
});

}

async function sendEmailOutlook(recipient, subject, content, user, pass) {
  const recipients = Array.isArray(recipient) ? recipient : [recipient];
  return new Promise((resolve, reject) => {
    nodeoutlook.sendEmail({
      host: "smtp.office365.com",
      port: 587,
      secure: false,
      auth: { user, pass },
      from: user,
      to: recipients,
      subject: subject,
      html: content,
      onError: (e) => reject(e),
      onSuccess: (i) => resolve(i),
    });
  });
}

// function sendEmailOutlook(recipient, subject, content, user, pass) {
//   const recipients = Array.isArray(recipient) ? recipient : [recipient];
  
//   nodeoutlook.sendEmail({
//     host: "smtp.office365.com",
//     port: 587,     // 465
//     secure: false, //true
//     auth: {
//       user: user,
//       pass: pass,
//     },
//     from: user,
//     to: recipients,
//     subject: subject,
//     html: content,
//     // text: content,
//     onError: (e) => console.log(e),
//     onSuccess: (i) => console.log(i),
//   });
// }

module.exports = {
  sendEmail,
  sendEmailOutlook
};
