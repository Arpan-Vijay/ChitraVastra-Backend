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

function isSuperAdmin(req, res, next) {
  if (req.body.userDetails.role == 0) {
    // User is an admin, continue to the next middleware
    next();
  } else {
    // User is not an admin, redirect to a different page or return an error response
    res.redirect("/");
  }
}

function isAdmin(req, res, next) {
  if (req.body.userDetails.role == 1) {
    // User is an admin, continue to the next middleware
    next();
  } else {
    // User is not an admin, redirect to a different page or return an error response
    res.redirect("/");
  }
}

let userOperations = require("./server/Dao/usersDao.js");


app.post("/organizationRegistration", userOperations.organizationRegistration);
app.post("/login", userOperations.adminLogin);
app.post("/generate-otp", userOperations.generateOtp);
app.post("/verify-otp", userOperations.verifyOtp);
app.post("/logEvent", cookieDecoder, userOperations.logEvent);
app.post("/logAdminEvent", cookieDecoder, userOperations.logAdminEvent);
app.post("/resetPassword", userOperations.resetPass);
//app.post('/approveRequest', userOperations.approveRequest);
app.get(
  "/getAllOrgs",
  cookieDecoder,
  isSuperAdmin,
  userOperations.getAllOrganisations
);





//app.put("/organizationEdit", userOperations.organizationEdit);
app.put("/ogrStatus/:orgId", userOperations.changeOrgStatus);
app.get("/getOrgInfoById/:orgId", userOperations.getOrgInfoById);
//admins
app.post("/saveGroup", cookieDecoder, userOperations.saveGroup);
app.post(
  "/saveDashboardDetailsWithAttributes",
  cookieDecoder,
  userOperations.saveDashboardDetailsWithAttributes
);
app.post(
  "/saveTableauDashboardDetailsWithAttributes",
  cookieDecoder,
  userOperations.saveTableauDashboardDetailsWithAttributes
);

app.post(
  "/saveClientConfiguration",
  cookieDecoder,
  userOperations.saveClientConfiguration
);
app.post(
  "/savePowerbiClientConfiguration",
  cookieDecoder,
  userOperations.savePowerbiClientConfiguration
);
app.post(
  "/saveTableauClientConfiguration",
  cookieDecoder,
  userOperations.saveTableauClientConfiguration
);
app.put(
  "/editDashboard/:dashboardId",
  cookieDecoder,
  userOperations.editDashboard
);
app.put(
  "/editTableauDashboard/:dashboardId",
  cookieDecoder,
  userOperations.editTableauDashboard
);

app.put(
  "/editPowerbiDashboard/:dashboardId",
  cookieDecoder,
  userOperations.editPowerbiDashboard
);
app.put(
  "/updatePowerbiDashboardDetailsWithDynamicRole/:dashboardId",
  upload.single("excel"),
  cookieDecoder,
  userOperations.updatePowerbiDashboardDetailsWithDynamicRole
);

app.put(
  "/updateClientConfiguration",
  cookieDecoder,
  userOperations.updateClientConfiguration
);
app.put(
  "/updatePowerbiClientConfiguration",
  cookieDecoder,
  userOperations.updatePowerbiClientConfiguration
);
app.put(
  "/updateTableauClientConfiguration",
  cookieDecoder,
  userOperations.updateTableauClientConfiguration
);

app.put("/updateUsers/:userId", cookieDecoder, userOperations.updateUsers);
app.put("/updateGroup/:groupId", cookieDecoder, userOperations.updateGroup);

app.post('/fetchDomoDataset', cookieDecoder, userOperations.fetchDomoDatasetForUser);

app.get(
  '/ai-flag/:id',
  cookieDecoder,
  userOperations.getAiFlagForDashboard
);


///////////////////////////////////////////////////////////////////////////////////////////////
//// --------- Functions to fetch Table Assets for the logged in user -----------//////
///////////////////////////////////////////////////////////////////////////////////////////////

app.get("/getUserAssets", cookieDecoder, userOperations.getUserAssets);


///////////////////////////////////////////////////////////////////////////////////////////////
//// ==================== Get Dataset Info by ID For Datasets =============//////
//////////////////////////////////////////////////////////////////////////////////////////////

app.get('/getUserDatasetInfoById/:id', cookieDecoder, userOperations.getUserDatasetInfoById);


////////////////////////////////////////////////////////////////////////////////////////////////
//// --------- Functions to fetch Platforms and Tables when directed to INTERACT -----------////
///////////////////////////////////////////////////////////////////////////////////////////////

app.post("/getUserPlatforms", cookieDecoder, userOperations.getUserPlatforms);

app.post("/getAllTableAssets", cookieDecoder, userOperations.getAllTableAssets);


///////////////////////////////////////////////////////////////////////////////////////////////
//// --------- Functions to fetch Snowflake Credentials and Create Connection -----------//////
///////////////////////////////////////////////////////////////////////////////////////////////

app.get('/api/snowflake/accounts', cookieDecoder, userOperations.getSnowflakeAccounts);
app.get('/api/snowflake/warehouses', userOperations.getSnowflakeWarehouses);
app.get('/api/snowflake/databases', userOperations.getSnowflakeDatabases);
app.get('/api/snowflake/schemas', userOperations.getSnowflakeSchemas);
app.get('/api/snowflake/tables', userOperations.getSnowflakeTables);


////////////////////////////////////////////////////////////////
//// --------- Snowflake Configration functions -----------//////
////////////////////////////////////////////////////////////////

app.get(
  "/getSnowflakeConfigById",
  cookieDecoder,
  userOperations.getSnowflakeConfigById
);

app.post(
  "/saveSnowflakeConfiguration",
  cookieDecoder,
  userOperations.saveSnowflakeConfiguration
);

app.put(
  "/updateSnowflakeConfiguration",
  cookieDecoder,
  userOperations.updateSnowflakeConfiguration
);

app.delete(
  "/deleteSnowflakeConfiguration",
  cookieDecoder,
  userOperations.deleteSnowflakeConfiguration
);


//////////////////////////////////////////////////////////////////////////////////
//// --------- CRUD Functions Snowflake Credentials into Database  -----------////
//////////////////////////////////////////////////////////////////////////////////

app.post("/saveSnowflakeTableAssetCredentials", cookieDecoder, userOperations.saveSnowflakeTableAssetCredentials);

app.put("/updateSnowflakeTableAssetCredentials", cookieDecoder, userOperations.updateSnowflakeTableAssetCredentials);

app.post("/deleteSnowflakeTableAssetCredentials", cookieDecoder, userOperations.deleteSnowflakeTableAssetCredentials);


////////////////////////////////////////////////////////////////
//// --------- MySql Configration functions -----------//////
////////////////////////////////////////////////////////////////

app.get(
  "/getMysqlConfigById",
  cookieDecoder,
  userOperations.getMysqlConfigById
);


app.post(
  "/saveMysqlConfiguration",
  cookieDecoder,
  userOperations.saveMysqlConfiguration
);

app.put(
  "/updateMysqlConfiguration",
  cookieDecoder,
  userOperations.updateMysqlConfiguration
);

app.delete(
  "/deleteMysqlConfiguration",
  cookieDecoder,
  userOperations.deleteMysqlConfiguration
);


///////////////////////////////////////////////////////////////////////////////////////////////
//// --------- Functions to fetch MySQL Credentials and Create Connection -----------//////
///////////////////////////////////////////////////////////////////////////////////////////////

app.get('/api/mysql/hosts', cookieDecoder, userOperations.getMysqlHosts);
app.get('/api/mysql/databases', cookieDecoder, userOperations.getMysqlDatabases);
app.get('/api/mysql/tables', cookieDecoder, userOperations.getMysqlTables);



//////////////////////////////////////////////////////////////////////////////////
//// --------- CRUD Functions MySQL Credentials into Database  -----------////
//////////////////////////////////////////////////////////////////////////////////

app.post("/saveMysqlTableAsset", cookieDecoder, userOperations.saveMysqlTableAsset);

app.put("/updateMysqlTableAsset", cookieDecoder, userOperations.updateMysqlTableAsset);

app.post("/deleteMysqlTableAsset", cookieDecoder, userOperations.deleteMysqlTableAsset);



////////////////////////////////////////////////////////////////
//// --------- MsSQL Configration functions -----------//////
////////////////////////////////////////////////////////////////


app.get(
  '/getMssqlConfigById',
  cookieDecoder,
  userOperations.getMssqlConfigById
);


app.post(
  '/saveMssqlConfiguration',
  cookieDecoder,
  userOperations.saveMssqlConfiguration
);


app.put(
  '/updateMssqlConfiguration',
  cookieDecoder,
  userOperations.updateMssqlConfiguration
);


app.delete(
  '/deleteMssqlConfiguration',
  cookieDecoder,
  userOperations.deleteMssqlConfiguration
);


///////////////////////////////////////////////////////////////////////////////////////////////
//// --------- Functions to fetch MsSQL Credentials and Create Connection -----------//////
///////////////////////////////////////////////////////////////////////////////////////////////


app.get('/api/sqlserver/connect', userOperations.getSqlServerConnection);

app.get('/api/sqlserver/databases', userOperations.getSqlServerDatabases);

app.get('/api/sqlserver/schemas', userOperations.getSqlServerSchemas);

app.get('/api/sqlserver/tables', userOperations.getSqlServerTables);

////////////////////////////////////////////////////////////////
//// --------- Share and Unshare Datasets functions -----------//////
////////////////////////////////////////////////////////////////


app.post("/getUsersAssignedToDatasets", cookieDecoder, userOperations.getUsersAssignedToDatasets);

app.post("/shareAsset", cookieDecoder, userOperations.shareAsset);

app.post(
  "/shareAssetToGroups",
  cookieDecoder,
  userOperations.shareAssetToGroups
);


app.delete(
  "/unshareAsset/:assetId/:userId",
  cookieDecoder,
  userOperations.unshareAsset
);

app.delete(
  "/unshareAssetFromGroup/:assetId/:groupId",
  cookieDecoder,
  userOperations.unshareAssetFromGroup
);

app.get("/getAssetsById", cookieDecoder, userOperations.getAssetsById);

app.get('/dashboard-asset-info/:dashboardId', cookieDecoder, userOperations.getDashboardAssetInfo);

// app.post('/askQuestionForDOMO', cookieDecoder, userOperations.askQuestionForDOMO);
app.post('/api/ask-question-snowflake', cookieDecoder, userOperations.askQuestionForSnowflake);
app.post('/api/ask-question-mysql', cookieDecoder, userOperations.askQuestionForMysql);

app.post('/api/ask-question-excel', cookieDecoder, userOperations.askQuestionForExcel);
// app.post('/getChartTypeMappingsandInsights', cookieDecoder, userOperations.getChartTypeMappingsandInsights);

app.post('/getInsights', cookieDecoder, userOperations.getInsights);
app.post('/getCharts', cookieDecoder, userOperations.getCharts);

// app.post('/api/ask-question-snowflake', cookieDecoder, userOperations.askQuestionForSnowflake);

app.post('/editQueryForDOMO', cookieDecoder, userOperations.editQueryForDOMO);

// app.post("/suggestedQuestionsForDOMO", cookieDecoder ,userOperations.suggestedQuestionsForDOMO);
app.post("/api/get-recommended-questions-snowflake", userOperations.getRecommendedQuestionsForSnowflake);
app.post('/api/get-recommended-questions-mysql', cookieDecoder, userOperations.getRecommendedQuestionsForMysql);

app.post('/api/recommended-questions-excel', cookieDecoder, userOperations.recommendedQuestionsForExcel);

app.post('/saveQuery', cookieDecoder, userOperations.saveQuery);
app.get('/getChatHistory', cookieDecoder, userOperations.getChatHistory);
app.delete('/chatHistory/:id', cookieDecoder, userOperations.deleteChatHistory);

// app.get('/api/snowflake/accounts',  userOperations.getSnowflakeAccounts);
// app.get('/api/snowflake/warehouses',  userOperations.getSnowflakeWarehouses);

app.post(
  "/saveDashboardDetails",
  upload.single('excel'),
  cookieDecoder,
  userOperations.saveDashboardDetails
);
app.post(
  "/saveTableauDashboardDetails",
  cookieDecoder,
  userOperations.saveTableauDashboardDetails
);

app.post(
  "/savePowerbiDashboardDetailsWithSingleRole",
  upload.single('excel'),
  cookieDecoder,
  userOperations.savePowerbiDashboardDetailsWithSingleRole
);

////////////////////////////////////////////////////////////////
//// --------- Upload / DELETE Excel function -----------//////
////////////////////////////////////////////////////////////////

// app.post(
//   '/uploadExcelFile',
//   upload.single('excelFile'), // 'excelFile' matches the name attribute in your file input
//   cookieDecoder,
//   userOperations.uploadExcelFile
// );
app.post(
  '/uploadExcelFile',
  upload.array('excelFiles'), // 'excelFile' matches the name attribute in your file input
  cookieDecoder,
  userOperations.uploadExcelFile
);

app.post(
  '/deleteExcelDataset',
  cookieDecoder,
  userOperations.deleteExcelDataset   // ← controller above
);


app.get('/getDatasetInfoById/:id', cookieDecoder, userOperations.getDatasetInfoById);
app.get('/getEmbedToken/:id', cookieDecoder, userOperations.getPowerBIEmbed);
app.get('/getTableauToken/:id', cookieDecoder, userOperations.getTableauToken);
app.post("/shareDashboard", cookieDecoder, userOperations.shareDashboard);
app.post(
  "/shareDashboardToGroup",
  cookieDecoder,
  userOperations.shareDashboardToGroup
);
app.get(
  "/getUsersOfDynamicGroup/:groupId",
  cookieDecoder,
  userOperations.getUsersOfDynamicGroup
);
app.get(
  "/getAllGroupsByOrgId",
  cookieDecoder,
  isAdmin,
  userOperations.getAllGroupsByOrgId
);
app.get(
  "/getUsersAssignedToDashboard/:id",
  cookieDecoder,
  userOperations.getUsersAssignedToDashboard
);
app.get(
  "/getDashboardInfoById/:id",
  cookieDecoder,
  userOperations.getDashboardInfoById
);
app.get(
  "/getTableauDashboardInfoById/:id",
  cookieDecoder,
  userOperations.getTableauDashboardInfoById
);
app.get(
  "/getClientInfoById",
  cookieDecoder,
  isAdmin,
  userOperations.getClientInfoById
);

app.get(
  "/getPowerBiClientInfoById",
  cookieDecoder,
  isAdmin,
  userOperations.getPowerBiClientInfoById
);
app.get(
  "/getTableauClientInfoById",
  cookieDecoder,
  isAdmin,
  userOperations.getTableauClientInfoById
);
app.get("/getDashboardsById", cookieDecoder, userOperations.getDashboardsById);
app.get("/getAllUserGroups", cookieDecoder, userOperations.getAllUserGroups);
app.get("/domo/dashboard/:id", cookieDecoder, userOperations.getDasboardView);
app.get(
  "/domo/analyticsDashboard",
  cookieDecoder,
  isAdmin,
  userOperations.getAnalyticsDashboardView
);
app.post(
  "/registerUsers",
  cookieDecoder,
  isAdmin,
  userOperations.registerUsers
);
app.put("/updateFilters/:rowId", cookieDecoder, userOperations.updateFilters);
app.put(
  "/updateGroupFilters/:rowId",
  cookieDecoder,
  userOperations.updateGroupFilters
);
app.put("/organizationEdit", cookieDecoder, userOperations.organizationEdit);
app.delete(
  "/unshareDashboard/:dashboardId/:userId",
  cookieDecoder,
  userOperations.unshareDashboard
);

app.delete(
  "/unshareDashboardFromGroup/:dashboardId/:groupId",
  cookieDecoder,
  userOperations.unshareDashboardFromGroup
);

app.delete(
  "/deleteGroupDashboard/:rowId",
  cookieDecoder,
  userOperations.deleteGroupDashboard
);

app.delete(
  "/deleteUserDashboards/:rowId",
  cookieDecoder,
  userOperations.deleteUserDashboards
);
app.delete("/deleteUser/:userId/:role", cookieDecoder, userOperations.deleteUser);

app.delete("/deleteGroup/:groupId", cookieDecoder, userOperations.deleteGroup);
app.post("/deleteGroupsInBulk/", cookieDecoder, userOperations.deleteGroupsInBulk);
app.post("/deleteUsersInBulk/", cookieDecoder, userOperations.deleteUsersInBulk);
app.post("/deleteDashboardsInBulk/", cookieDecoder, userOperations.deleteDashboardsInBulk);
app.post(
  "/uploadUsersFile",
  upload.single("excel"),
  cookieDecoder,
  userOperations.uploadUsers
);
app.post(
  "/savePowerbiDashboardDetailsWithDynamicRole",
  upload.single("excel"),
  cookieDecoder,
  userOperations.savePowerbiDashboardDetailsWithDynamicRole
);


app.post(
  "/uploadProfileImage",
  upload.single("image"),
  cookieDecoder,
  userOperations.uploadProfileImage
);

app.post(
  "/uploadOrgIcon/:orgId",
  upload.single("image"),
  cookieDecoder,
  userOperations.uploadOrgIcon
);

app.get("/getSuperAdminDetails", cookieDecoder, userOperations.getSuperAdminDetails);
app.get("/retrieveOrgIcon/:orgId", cookieDecoder, userOperations.retrieveOrgIcon);
app.get("/retrieveProfileImage", cookieDecoder, userOperations.retrieveProfileImage);
app.delete(
  "/deleteProfileImage",
  userOperations.deleteProfileImage
);
app.delete(
  "/removeUserFromGroup/:groupId/:userId",
  cookieDecoder,
  userOperations.removeUserFromGroup
);
app.delete(
  "/deleteDashboard/:rowId",
  cookieDecoder,
  userOperations.deleteDashboard
);
//users
app.get(
  "/getAllUsersByOrgId",
  cookieDecoder,
  isAdmin,
  userOperations.getAllUsersByOrgId
);

app.get(
  "/getAllUsersByGroupId/:groupId",
  cookieDecoder,
  userOperations.getAllUsersByGroupId
);
app.get(
  "/getUserInfoById/:userId",
  cookieDecoder,
  userOperations.getUserInfoById
);
app.get(
  "/getGroupsAssignedDashboardsByUserId/:userId",
  cookieDecoder,
  userOperations.getGroupsAssignedDashboardsByUserId
);
app.get(
  "/getGroupInfoById/:groupId",
  cookieDecoder,
  userOperations.getGroupInfoById
);
app.get(
  "/getAllDynamicValuesForDynamicGroup",
  cookieDecoder,
  isAdmin,
  userOperations.getAllDynamicValuesForDynamicGroup
);
app.post("/saveFilterDetails", cookieDecoder, userOperations.saveFilterDetails);
app.post("/saveSmtpData", cookieDecoder, userOperations.saveSmtpData);
app.put("/editSmtpData", cookieDecoder, userOperations.editSmtpData);

app.post(
  "/saveGroupFilterDetails",
  cookieDecoder,
  userOperations.saveGroupFilterDetails
);
app.post(
  "/assignGroupToUsers/:groupId",
  cookieDecoder,
  userOperations.assignGroupToUsers
);
app.get(
  "/getSmtpInfoByid",
  cookieDecoder,
  userOperations.getSmtpInfoByid
);
app.get(
  "/getDashboardsByUserId/:userId",
  cookieDecoder,
  userOperations.getDashboardsByUserId
);

app.get(
  "/getDashboardsByGroupId/:groupId",
  cookieDecoder,
  userOperations.getDashboardsByGroupId
);

// Add the route to handle the request
app.post("/saveColorTheme", cookieDecoder, isAdmin, userOperations.saveColorTheme);

// Add the route to handle the request
app.get("/getColorTheme/:org_id", cookieDecoder, userOperations.getColorTheme);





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
