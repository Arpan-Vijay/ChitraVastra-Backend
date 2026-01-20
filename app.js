const express = require("express");
const http = require("http");
const path = require("path");
const cors = require("cors");
const jwt = require("jsonwebtoken");
const dotenv = require("dotenv");
const multer = require("multer");
const { json, urlencoded } = require("body-parser");
const cookieParser = require("cookie-parser");
const { errorHandler } = require("errorhandler");



const storage = multer.diskStorage({
  destination: function (req, file, cb) {
    // console.log(path.join(__dirname, "./server/uploads/"));
    cb(null, path.join(__dirname, "./server/uploads/"));
  },
  filename: function (req, file, cb) {
    cb(null, Date.now() + "-" + file.originalname);
  },
});
const upload = multer({ storage: storage });

dotenv.config();

const app = express();


app.use(cors());
app.use(json());
app.use(urlencoded({ extended: true }));
app.use(cookieParser());

// all environments
app.set("port", process.env.PORT || 3001);
app.set("view engine", "ejs");
app.use(express.static(path.join(__dirname, "public")));

// development only
// if (app.get("env") === "development") {
//   app.use(errorHandler());
// }

const cookieDecoder = (req, res, next) => {
  // console.log("cookeis", req.headers);
  if (req.headers.accesstoken) {
    // console.log(`found access token`);
    const userDetails = jwt.decode(
      req.headers.accesstoken,
      process.env.SECRET_KEY
    );
    console.log("userdetails", userDetails);
    req.body.userDetails = userDetails;
    next();
  } else {
    res.sendStatus(401);
  }
};



function isAdmin(req, res, next) {
  if (req.body.userDetails.role == 1) {
    // role is an admin, continue to the next middleware
    next();
  } else {
    // User is not an admin, redirect to a different page or return an error response
    res.redirect("/");
  }
}

let userOperations = require("./server/Dao/usersDao.js");



// //////////////// LOG EVENT : To loge every event of the customer in the website ///////////////////////

app.post("/logEvent", cookieDecoder, userOperations.logEvent);

///////////////////////  Login and Reset Password Process  ///////////////////////////////////////////////

app.post("/login", userOperations.login);


app.post("/signup", userOperations.signup);

app.post("/request-password-reset", userOperations.requestPasswordReset);

app.post("/request-password-reset", userOperations.requestPasswordReset);
app.post("/verify-password-otp", userOperations.verifyPasswordOtp);
app.post("/reset-password", userOperations.resetPassword);
app.post("/cancel-password-reset", userOperations.cancelPasswordReset);



const root = path.join(__dirname, "/public");
app.use("/", express.static(root));
app.get("/", (req, res) => {
  res.sendFile(path.join(__dirname + "/public/index.html"));
});
// app.use('*', express.static('public'));
app.get("*", (req, res) => {
  let url = path.join(__dirname, "public", "index.html");
  // if (!url.startsWith("/app/"))
  //   // we're on local windows
  //   url = url.substring(1);
  res.sendFile(url);
});

// Delete expired OTPs from the database
// setInterval(() => {
//   const currentTime = new Date().getTime();
//   const deleteQuery = `DELETE FROM otps WHERE expiry_time < '${currentTime}'`;
//   connection.query(deleteQuery, (deleteError, deleteResults, deleteFields) => {
//     if (deleteError) {
//       console.log(deleteError);
//     }
//     console.log(`${deleteResults.affectedRows} expired OTPs deleted from database`);
//   });
// }, 3600000); // Run every hour

/**
 * On all requests add headers
 **/
var allowCrossDomain = function (req, res, next) {
  res.header("Access-Control-Allow-Origin", "*");
  res.header("Access-Control-Allow-Headers", "X-Requested-With");
  res.header("Access-Control-Allow-Headers", "Content-Type");
  res.header("Access-Control-Allow-Methods", "GET,PUT,POST,DELETE");
};

//app.configure(function () {
app.use(allowCrossDomain);
//});

////////////////////////////////////////////
http.createServer(app).listen(app.get("port"), function () {
  console.log("Express server listening on port " + app.get("port"));
});
