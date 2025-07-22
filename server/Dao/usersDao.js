const snowflake = require('snowflake-sdk');
const { BedrockRuntimeClient, InvokeModelCommand } = require("@aws-sdk/client-bedrock-runtime");
const path = require("path");
const OpenAI = require('openai');
const connectionProvider = require("../mySqlConnectionStringProvider.js");
const jwt = require("jsonwebtoken");
const embed = require("../embed");
const XLSX = require("xlsx");
const fs = require("fs");
const { getSignedUrl } = require("@aws-sdk/s3-request-presigner");
const bcrypt = require("bcrypt");
const { promisify } = require("util");
const nodemailer = require("nodemailer");
const { query } = require("express");
const { sendEmail, sendEmailOutlook } = require("./emailSender");
const emailQueue = require("./emailServer.js");
let embedToken = require("../embedConfigService.js");
const utils = require("../utils.js");
const { unlink } = require('fs').promises; // For deleting temporary files
const axios = require('axios');
const embedConfig = require("../config/config.json");
const mysql = require('mysql2');
const sqlite3 = require('sqlite3').verbose();
const { v4: uuidv4 } = require('uuid');
// const { jsonrepair } = require('jsonrepair');
const { DateTime } = require('luxon');
const { jsonrepair } = require('jsonrepair');

const sql = require('mssql');




const {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
  DeleteObjectCommand,
} = require("@aws-sdk/client-s3");
const s3Client = new S3Client({
  region: process.env.AWS_REGION,
  credentials: {
    accessKeyId: process.env.AWS_ACCESS_KEY,
    secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY,
  },
});

const client = new BedrockRuntimeClient({
  region: "us-east-1",
  credentials: {
    accessKeyId: process.env.AWS_ACCESS_KEY,
    secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY,
  }
});

async function callLlama4Scout(promptText) {
  const input = {
    modelId: "arn:aws:bedrock:us-east-1:032027368343:inference-profile/us.meta.llama4-scout-17b-instruct-v1:0",
    contentType: "application/json",
    accept: "application/json",
    body: JSON.stringify({
      prompt: promptText,
      max_gen_len: 8192,
      temperature: 0.5,
      top_p: 0.9,
    }),
  };

  const command = new InvokeModelCommand(input);

  try {
    const response = await client.send(command);
    const responseBody = response.body.transformToString(); // AWS SDK v3 stream handling

    console.log("LLaMA Response:", JSON.parse(responseBody));
    return JSON.parse(responseBody);
  } catch (error) {
    console.error("Error calling LLaMA 4 Scout:", error);
    throw error;
  }
}


const unlinkAsync = promisify(fs.unlink);

const openai = new OpenAI({
  apiKey: process.env.OPENAI_API_KEY,
});

async function processEmailQueue(
  userData,
  admin,
  subject,
  contentText,
  emailSender,
  pass,
  emailPlatform,
) {
  try {
    userData.forEach((user) => {
      emailQueue.add({
        user,
        content: `Dear ${user[0] + " " + user[1]}, <br> ${contentText}`,
        emailSender: emailSender,
        pass: pass,
        subject: subject,
        emailPlatform: emailPlatform,
        //   content: `Dear ${user[0] + " " + user[1]}, <br>
        // Welcome to Embed App! We're thrilled to have you join us as a new member.<br><br>
        // Your Admin, ${admin} has invited you to join the experience. Please visit https://embed.diacto.com/reset-password to set your password and start with your wonderful journey.`,
      }, {
        removeOnComplete: true, // ✅ Removes job after completion
        removeOnFail: true,
        attempts: 5,
        // backoff: {
        //   type: "exponential", // Exponential backoff strategy
        //   delay: 5000 // Initial delay (5 seconds)
        // }
      });
    });
  } catch (error) {
    console.error("Error enqueuing email jobs:", error);
  }
}

exports.uploadOrgIcon = async function (req, res) {
  const path = req.file.path;
  const fileContent = fs.readFileSync(path);
  const params = {
    Bucket: process.env.S3_BUCKET,
    Key: "OrgIcon-" + req.params.orgId,
    Body: fileContent,
  };

  const command = new PutObjectCommand(params);

  try {
    const response = await s3Client.send(command);
    //console.log("Image uploaded successfully. Location:", response);
    await unlinkAsync(path);
    res.status(200).send({ message: "uploaded successfully" });
  } catch (error) {
    console.error("Error uploading image:", error);
  }
};

exports.uploadProfileImage = async function (req, res) {
  const path = req.file.path;
  const fileContent = fs.readFileSync(path);
  const params = {
    Bucket: process.env.S3_BUCKET,
    Key: "Image-" + req.body.userDetails.adminId,
    Body: fileContent,
  };

  const command = new PutObjectCommand(params);

  try {
    const response = await s3Client.send(command);
    //console.log("Image uploaded successfully. Location:", response);
    await unlinkAsync(path);
    res.status(200).send({ message: "uploaded successfully" });
  } catch (error) {
    console.error("Error uploading image:", error);
  }
};

exports.retrieveOrgIcon = async function (req, res) {
  const params = {
    Bucket: process.env.S3_BUCKET,
    Key: "OrgIcon-" + req.params.orgId,
    ResponseContentType: "image/jpeg",
  };

  const command = new GetObjectCommand(params);

  try {
    // const response = await s3Client.send(command);
    // const imageFile = response.Body;
    const url = await getSignedUrl(s3Client, command, { expiresIn: 3600 });
    //console.log("Image retrieved successfully.", url);
    res.status(200).send({ dataUrl: url });
  } catch (error) {
    console.error("Error retrieving image:", error);
  }
};

//
exports.retrieveProfileImage = async function (req, res) {
  const params = {
    Bucket: process.env.S3_BUCKET,
    Key: "Image-" + req.body.userDetails.adminId,
    ResponseContentType: "image/jpeg",
  };

  const command = new GetObjectCommand(params);

  try {
    // const response = await s3Client.send(command);
    // const imageFile = response.Body;
    const url = await getSignedUrl(s3Client, command, { expiresIn: 3600 });
    // console.log("Image retrieved successfully.", url);
    res.status(200).send({ dataUrl: url });
  } catch (error) {
    console.error("Error retrieving image:", error);
  }
};

exports.deleteProfileImage = async function (req, res) {
  const deleteParams = {
    Bucket: process.env.S3_BUCKET,
    Key: "testImage.jpg",
  };

  const deleteCommand = new DeleteObjectCommand(deleteParams);

  try {
    const data = await s3Client.send(deleteCommand);
    // console.log("Object deleted successfully");
    res.status(200).send({ message: "uploaded successfully" });
  } catch (error) {
    console.error("Error deleting object:", error);
  }
};

exports.getPowerBIEmbed = async function (req, res) {
  const userDetails = req.body.userDetails;
  const dashBoardId = req.params.id;
  const connection =
    connectionProvider.mysqlConnectionStringProvider.getMysqlConnection();
  // let excludeUserFlag = false;
  const queryStatement = `select d.dashboard_embed_id, d.dashboard_name, d.workspace_id, d.single_role, d.trusted_attribute, c.admin_client_secret, c.admin_client_id, c.admin_tenant_id from 
    dashboard_info d 
    inner join client_info_powerbi c on d.admin_id=c.admin_id 
    where d.id=?`;
  connection.query(
    queryStatement,
    [dashBoardId],
    async function (err, rows, fields) {
      if (err) {
        res.status(500).send("Internal Server Error");
        connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
          connection
        );
      } else {
        const clientCredentials = rows[0];
        embedConfig.clientId = clientCredentials?.admin_client_id;
        embedConfig.workspaceId = clientCredentials?.workspace_id;
        embedConfig.reportId = clientCredentials?.dashboard_embed_id;
        embedConfig.clientSecret = clientCredentials?.admin_client_secret;
        embedConfig.tenantId = clientCredentials?.admin_tenant_id;
        embedConfig.userName = userDetails?.workEmail;

        const config = {
          filters: [],
        };

        if (userDetails.role === 2) {
          const groupDashboardQuery = `select gf.*, gi.category, gi.dynamic_parameter from group_filter_info gf 
          left join groups_info gi on gf.groups_info_id = gi.id 
          where dashboard_info_id = ?`;
          const payload = [dashBoardId];
          connection.query(
            groupDashboardQuery,
            payload,
            function (err, rows1, fields) {
              if (err) {
                res.status(500).send("Internal Server Error");
                connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
                  connection
                );
              } else {
                // console.log("first Console", rows1);
                const filterMerge = (mergedFilter, mergingFilter) => {
                  mergingFilter.forEach((f) => {
                    f.values?.forEach((v) => {
                      if (!config.filters?.find((f) => f == v)) {
                        config.filters.push(v);
                      }
                    });
                  });
                  return mergedFilter;
                };
                const closedGroupsId = [];
                let closedGroups = [];
                const dynamicGroups = [];
                rows1.forEach((r) => {
                  if (r.category == 0) {
                    closedGroupsId.push(r.groups_info_id);
                    closedGroups.push(r);
                  } else if (r.category == 1) {
                    dynamicGroups.push(r);
                  }
                });
                // console.log("closed group", closedGroups);
                // console.log("dynamic group", dynamicGroups);
                const filteredGroups = [];
                dynamicGroups.forEach((r) => {
                  const dynamicObject = JSON.parse(r.dynamic_parameter);
                  const filterProperties = Object.keys(dynamicObject);
                  filterProperties.every((f) => {
                    const values = dynamicObject[f];
                    let valueToSearch = null;
                    if (f == "Job Title") {
                      valueToSearch = req.body.userDetails.jobTitle;
                    } else if (f == "Location") {
                      valueToSearch = req.body.userDetails.location;
                    } else if (f == "Department") {
                      valueToSearch = req.body.userDetails.department;
                    }
                    if (values.find((v) => v == valueToSearch)) {
                      filteredGroups.push(r);
                      return true;
                    }
                  });
                });
                // console.log("Filtered groups", filteredGroups);
                let userMapQuery = `select * from group_user where user_id = ? and group_id in (?)`;
                let userMapPayload = [userDetails.adminId, closedGroupsId];
                if (!closedGroups.length) {
                  userMapQuery = `select * from group_user where user_id = ? and group_id in (null)`;
                  userMapPayload = [userDetails.adminId];
                }

                connection.query(
                  userMapQuery,
                  userMapPayload,
                  function (err, rows2, fields) {
                    if (err) {
                      res.status(500).send("Internal Server Error");
                      connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
                        connection
                      );
                    } else {
                      // console.log("second console", rows2);
                      const filterdClosedGroups = closedGroups.filter((c) => {
                        if (
                          rows2.find((r) => {
                            return r.group_id == c.groups_info_id;
                          })
                        ) {
                          return c;
                        }
                      });
                      filterdClosedGroups.forEach((f) => {
                        filteredGroups.push(f);
                      });
                      // console.log("filterdClosedGroups", filterdClosedGroups);
                      // console.log("filteredGroups", filteredGroups);
                      const dashboardsFilters = [];
                      filteredGroups.forEach((r) => {
                        const parsedFilter = JSON.parse(r.filter);
                        // console.log("parsedFilter", parsedFilter);
                        filterMerge(dashboardsFilters, parsedFilter);
                      });
                      // console.log("CONFIG", config.filters);
                      // console.log("dashboardsFilters", dashboardsFilters);
                      const query = `select * from filter_info where dashboard_id = ? and user_id = ?`;
                      const queryParams = [dashBoardId, userDetails.adminId];
                      connection.query(
                        query,
                        queryParams,
                        async function (err, rows, fields) {
                          if (err) {
                            res.status(500).send("Internal Server Error");
                            connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
                              connection
                            );
                          } else {
                            // console.log("third console", rows);
                            let finalRoles;
                            if (rows.length) {
                              // config.filters = [
                              //   ...(JSON.parse(rows[0]?.filter) || []),
                              // ];
                              const individualFilter = JSON.parse(
                                rows[0]?.filter
                              );
                              filterMerge(config.filters, individualFilter);
                              // console.log("ConfigFINAL1", config.filters);
                              // embed.handleRequest(req, res, next, config);
                              finalRoles = config.filters;
                              // let result = await embedToken.getEmbedInfo();
                              // res.status(result.status).send(result);
                              // connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
                              //   connection
                              // );
                            } else {
                              //filteredGroups
                              if (filteredGroups.length) {
                                // filterMerge(config.filters, dashboardsFilters);
                                // console.log("ConfigFINAL2", config.filters);
                                // embed.handleRequest(req, res, next, config);
                                finalRoles = config.filters;
                                // embedConfig.role = config.filters;
                                // let result = await embedToken.getEmbedInfo();
                                // res.status(result.status).send(result);
                                // connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
                                //   connection
                                // );
                              }
                            }
                            if (clientCredentials?.trusted_attribute === 0) {
                              const allRoles = clientCredentials.single_role
                                .split(",")
                                .concat(finalRoles);
                              embedConfig.role = allRoles;
                              let result = await embedToken.getEmbedInfo();
                              res.status(result.status).send(result);
                            } else if (
                              clientCredentials.trusted_attribute === 1
                            ) {
                              const query = `Select * from powerbi_dashboards_user_roles where dashboard_id = ? and user_email = ?`;
                              const payload = [
                                dashBoardId,
                                userDetails.workEmail,
                              ];
                              connection.query(
                                query,
                                payload,
                                async function (err, rows1, fields) {
                                  if (err) {
                                    res
                                      .status(500)
                                      .send("Internal Server Error");
                                    connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
                                      connection
                                    );
                                  } else {
                                    // console.log("rows1", rows1);
                                    if (rows1.length >= 1) {
                                      const roles = rows1[0]?.roles?.split(",");
                                      const allRoles =
                                        roles?.concat(finalRoles);
                                      embedConfig.role = allRoles;
                                    }
                                    console.log("rows1", rows1);
                                    let result =
                                      await embedToken.getEmbedInfo();
                                    res.status(result.status).send(result);
                                    connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
                                      connection
                                    );
                                  }
                                }
                              );
                            }
                          }
                        }
                      );
                    }
                  }
                );
              }
            }
          );
        } else if (userDetails.role === 1) {
          if (clientCredentials.trusted_attribute === 0) {
            embedConfig.role = clientCredentials.single_role.split(",");
            let result = await embedToken.getEmbedInfo();
            res.status(result.status).send(result);
          } else if (clientCredentials.trusted_attribute === 1) {
            const query = `Select * from powerbi_dashboards_user_roles where dashboard_id = ? and user_email = ?`;
            const payload = [dashBoardId, userDetails.workEmail];
            connection.query(
              query,
              payload,
              async function (err, rows1, fields) {
                if (err) {
                  res.status(500).send("Internal Server Error");
                  connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
                    connection
                  );
                } else {
                  // console.log("rows1", rows1);
                  const roles = rows1[0]?.roles?.split(",");
                  embedConfig.role = roles;
                  let result = await embedToken.getEmbedInfo();
                  res.status(result.status).send(result);
                  connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
                    connection
                  );
                }
              }
            );
          }
        }
      }
    }
  );
};

exports.getTableauToken = async function (req, res) {
  const userDetails = req.body.userDetails;
  const dashBoardId = req.params.id;
  const orgId = userDetails.organisationId;
  const adminId = userDetails.adminId;
  const connection =
    connectionProvider.mysqlConnectionStringProvider.getMysqlConnection();

  const queryStatement = `select d.dashboard_embed_id,d.dashboard_name,c.app_secret_id,c.app_client_id,c.app_secret_value,c.admin_username,ti.filter_info from 
    dashboard_info d 
    inner join client_info_tableau c on d.admin_id=c.admin_id 
    left join trusted_attribute_info ti on d.id = ti.dashboard_info_id where d.id=?`;
  connection.query(queryStatement, [dashBoardId], function (err, rows, fields) {
    if (err) {
      console.log("ERROR First", err);
      res.status(500).send("Internal Server Error");
      connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
        connection
      );
    } else {
      const trustedAttributes = JSON.parse(rows[0]?.filter_info) || [];
      // prepare config
      const config = {
        clientId: rows[0].admin_client_id,
        clientSecret: rows[0].admin_client_secret,
        embedId: rows[0].dashboard_embed_id,
        filters: [],
      };
      const secretKey = rows[0].app_secret_value;
      const issuer = rows[0].app_client_id;
      const secretId = rows[0].app_secret_id;
      const adminUsername = rows[0].admin_username;
      const embedLink = rows[0].dashboard_embed_id;
      const currentTimestamp = Math.floor(Date.now() / 1000);
      const tokenPayload = {
        jti: new Date().getTime().toString(),
        iss: issuer,
        aud: "tableau",
        sub: adminUsername,
        scp: ["tableau:views:embed", "tableau:metrics:embed"],
        exp: currentTimestamp + 5,
      };
      if (userDetails.role === 2) {
        const groupDashboardQuery = `select gf.*, gi.category, gi.dynamic_parameter from group_filter_info gf 
      left join groups_info gi on gf.groups_info_id = gi.id 
      where dashboard_info_id = ?`;
        const payload = [dashBoardId];
        connection.query(
          groupDashboardQuery,
          payload,
          function (err, rows1, fields) {
            if (err) {
              console.log("ERROR1", err);
              res.status(500).send("Internal Server Error");
              connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
                connection
              );
            } else {
              const filterMerge = (mergedFilter, mergingFilter) => {
                mergingFilter.forEach((f) => {
                  const index = mergedFilter.findIndex(
                    (df) => df.column == f.column
                  );
                  if (index == -1) {
                    mergedFilter.push(f);
                  } else {
                    f.values.forEach((v) => {
                      if (!mergedFilter[index].values.find((f) => f == v)) {
                        mergedFilter[index].values.push(v);
                      }
                    });
                  }
                });
                return mergedFilter;
              };
              const closedGroupsId = [];
              let closedGroups = [];
              const dynamicGroups = [];
              rows1.forEach((r) => {
                if (r.category == 0) {
                  closedGroupsId.push(r.groups_info_id);
                  closedGroups.push(r);
                } else if (r.category == 1) {
                  dynamicGroups.push(r);
                }
              });
              const filteredGroups = [];
              dynamicGroups.forEach((r) => {
                const dynamicObject = JSON.parse(r.dynamic_parameter);
                const filterProperties = Object.keys(dynamicObject);
                filterProperties.every((f) => {
                  const values = dynamicObject[f];
                  let valueToSearch = null;
                  if (f == "Job Title") {
                    valueToSearch = req.body.userDetails.jobTitle;
                  } else if (f == "Location") {
                    valueToSearch = req.body.userDetails.location;
                  } else if (f == "Department") {
                    valueToSearch = req.body.userDetails.department;
                  }
                  if (values.find((v) => v == valueToSearch)) {
                    filteredGroups.push(r);
                    return true;
                  }
                });
              });
              let userMapQuery = `select * from group_user where user_id = ? and group_id in (?)`;
              let userMapPayload = [userDetails.adminId, closedGroupsId];
              if (!closedGroups.length) {
                userMapQuery = `select * from group_user where user_id = ? and group_id in (null)`;
                userMapPayload = [userDetails.adminId];
              }

              connection.query(
                userMapQuery,
                userMapPayload,
                function (err, rows2, fields) {
                  if (err) {
                    console.log("ERROR2", err);
                    res.status(500).send("Internal Server Error");
                    connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
                      connection
                    );
                  } else {
                    const filterdClosedGroups = closedGroups.filter((c) => {
                      if (
                        rows2.find((r) => {
                          return r.group_id == c.groups_info_id;
                        })
                      ) {
                        return c;
                      }
                    });
                    filterdClosedGroups.forEach((f) => {
                      filteredGroups.push(f);
                    });
                    const dashboardsFilters = [];
                    filteredGroups.forEach((r) => {
                      const parsedFilter = JSON.parse(r.filter);
                      filterMerge(dashboardsFilters, parsedFilter);
                    });
                    const query = `select * from filter_info where dashboard_id = ? and user_id = ?`;
                    const queryParams = [dashBoardId, userDetails.adminId];
                    connection.query(
                      query,
                      queryParams,
                      function (err, rows, fields) {
                        if (err) {
                          console.log("ERROR3", err);
                          res.status(500).send("Internal Server Error");
                          connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
                            connection
                          );
                        }
                        if (trustedAttributes[0]?.values[0] == "email") {
                          trustedAttributes[0].values[0] =
                            userDetails?.workEmail;
                        } else if (
                          trustedAttributes[0]?.values[0] == "job_title"
                        ) {
                          trustedAttributes[0].values[0] =
                            userDetails?.jobTitle;
                        } else if (
                          trustedAttributes[0]?.values[0] == "department"
                        ) {
                          trustedAttributes[0].values[0] =
                            userDetails?.department;
                        } else if (
                          trustedAttributes[0]?.values[0] == "location"
                        ) {
                          trustedAttributes[0].values[0] =
                            userDetails?.location;
                        }
                        if (rows.length) {
                          config.filters = [
                            ...trustedAttributes,
                            ...(JSON.parse(rows[0]?.filter) || []),
                          ];
                          filterMerge(config.filters, dashboardsFilters);
                          console.log("ALL FILTERS", config.filters);
                          config.filters.forEach((f) => {
                            tokenPayload[f.column] = f.values;
                          });
                          const token = jwt.sign(tokenPayload, secretKey, {
                            header: {
                              typ: "JWT",
                              kid: secretId,
                              iss: issuer,
                              alg: "HS256",
                            },
                          });
                          console.log("Tab Token", tokenPayload);
                          res.send({ token: token, embedLink: embedLink });
                          connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
                            connection
                          );
                        } else {
                          if (filteredGroups.length) {
                            config.filters = [...trustedAttributes];
                            filterMerge(config.filters, dashboardsFilters);
                            console.log("ALL FILTERS", config.filters);
                            config.filters.forEach((f) => {
                              tokenPayload[f.column] = f.values;
                            });
                            const token = jwt.sign(tokenPayload, secretKey, {
                              header: {
                                typ: "JWT",
                                kid: secretId,
                                iss: issuer,
                                alg: "HS256",
                              },
                            });
                            console.log("Tab Token", token);
                            res.send({ token: token, embedLink: embedLink });
                            connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
                              connection
                            );
                          }
                        }
                      }
                    );
                  }
                }
              );
            }
          }
        );
      } else if (userDetails.role === 1) {
        // embed.handleRequest(req, res, next, config);
        tokenPayload["AllAccess"] = ["yes"];
        const token = jwt.sign(tokenPayload, secretKey, {
          header: {
            typ: "JWT",
            kid: secretId,
            iss: issuer,
            alg: "HS256",
          },
        });

        res.send({ token: token, embedLink: embedLink });
        connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
          connection
        );
      }
    }
  });

  // const credentialsQuery = `Select * from client_info_tableau where org_id = ? and admin_id = ?`;
  // const queryPayload = [orgId, adminId];
  // connection.query(
  //   credentialsQuery,
  //   queryPayload,
  //   function (err, rows, fields) {
  //     if (err) {
  //       response.send(500, { error: err });
  //       connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
  //         connection
  //       );
  //     } else {
  //       console.log("ROWS", rows[0]);
  //     }
  //   }
  // );
  // const secretKey = "oSY2ztSa5n+P4cUCngVc6QTt2EeiJdWC5W8W9xYMWyQ=";
  // const currentTimestamp = Math.floor(Date.now() / 1000);
  // const payload = {
  //   jti: new Date().getTime().toString(),
  //   iss: "b2ea5435-80db-4faa-800f-184f6e4c538c",
  //   aud: "tableau",
  //   sub: "rajat.harbola@diacto.com",
  //   scp: ["tableau:views:embed", "tableau:metrics:embed"],
  //   exp: currentTimestamp + 5,
  //   Username: ["def@gmail.com"],
  //   Segment: ["Corporate"],
  // };

  // const token = jwt.sign(payload, secretKey, {
  //   header: {
  //     typ: "JWT",
  //     kid: "8ab27b3f-4c49-4571-b10d-957382ebcd5d",
  //     iss: "b2ea5435-80db-4faa-800f-184f6e4c538c",
  //     alg: "HS256",
  //   },
  // });

  // res.send(token);
};

// org sign up
exports.organizationRegistration = function (request, response) {
  const connection =
    connectionProvider.mysqlConnectionStringProvider.getMysqlConnection();
  const selectQuery = "select * from organization_info where company_name=?";
  const selectQueryPayload = [request.body.companyName];
  connection.query(
    selectQuery,
    selectQueryPayload,
    function (err, rows, fields) {
      if (err) {
        response.send(500, { error: err });
        connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
          connection
        );
      }

      if (rows.length && (rows[0]?.status == 0 || rows[0]?.status == 1)) {
        if (rows[0]?.status == 0) {
          response.send({ message: "Already a pending request found!" });
          connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
            connection
          );
        }
        if (rows[0]?.status == 1) {
          response.send({ message: "Already an approved request found!" });
          connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
            connection
          );
        }
      } else {
        function getNumericalValue(tools) {
          const hasDomo = tools.includes("DOMO");
          const hasPowerBI = tools.includes("PowerBI");
          const hasTableau = tools.includes("Tableau");

          // Determine the numerical value based on combinations
          if (hasDomo && hasPowerBI && hasTableau) {
            return 7; // Domo, PowerBI, and Tableau
          } else if (hasDomo && hasPowerBI) {
            return 4; // Domo and PowerBI
          } else if (hasDomo && hasTableau) {
            return 5; // Domo and Tableau
          } else if (hasPowerBI && hasTableau) {
            return 6; // PowerBI and Tableau
          } else if (hasDomo) {
            return 1; // Domo only
          } else if (hasPowerBI) {
            return 2; // PowerBI only
          } else if (hasTableau) {
            return 3; // Tableau only
          } else {
            return 0; // None selected or invalid combination
          }
        }
        const selectedTools = request.body.selectedTools;
        const queryStatement =
          "insert into organization_info (first_name,last_name,work_email,company_name,job_title,phone,department,location,platform_flag) values (?,?,?,?,?,?,?,?,?)";
        const queryStatement1 =
          "insert into admin_info (first_name,last_name,work_email,organisation_id,job_title,phone,status,role,department,location) values (?,?,?,?,?,?,?,?,?,?)";
        const payload = [
          request.body.firstName,
          request.body.lastName,
          request.body.workEmail,
          request.body.companyName.toLowerCase(),
          request.body.jobTitle,
          request.body.phone,
          request.body.department,
          request.body.location,
          getNumericalValue(selectedTools),
        ];
        if (connection) {
          connection.query(
            queryStatement,
            payload,
            function (err, rows1, fields) {
              if (err) {
                response.send(500, { error: err });
                connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
                  connection
                );
              }
              const payload1 = [
                request.body.firstName,
                request.body.lastName,
                request.body.workEmail,
                rows1.insertId,
                request.body.jobTitle,
                request.body.phone,
                1,
                1,
                request.body.department,
                request.body.location,
              ];

              connection.query(
                queryStatement1,
                payload1,
                function (err, rows2, fields) {
                  if (err) {
                    response.send(500, { error: err });
                    connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
                      connection
                    );
                  } else {

                    const queryCredetials = `Select email, password, email_platform from smtp_data where org_id = ?`;
                    const load = rows2.insertId;
                    connection.query(
                      queryCredetials,
                      load,
                      function (err, rows3, fields) {
                        if (err) {
                          response.send(500, { error: err });
                          connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
                            connection
                          );
                        } else {
                          const adminName =
                            request.body.firstName + " " + request.body.lastName;
                          const subject = "Welcome to Embed App!";
                          const content = `Dear ${adminName}, <br>
                                       Welcome to Embed App! We're thrilled to have your Organisation onboard.<br><br>
                                       Please visit this <a href="https://embed.diacto.com/reset-password"><b>link</b></a> to set your password and start with your wonderful journey.`;
                          const senderEmail = rows3[0].email;
                          const pass = rows3[0].password;
                          const emailPlatform = rows3[0].email_platform;
                          emailPlatform == "Gmail" ?
                            sendEmail(
                              request.body.workEmail,
                              subject,
                              content,
                              senderEmail,
                              pass
                            ) : emailPlatform == "Outlook" ?
                              sendEmailOutlook(
                                request.body.workEmail,
                                subject,
                                content,
                                senderEmail,
                                pass
                              ) : ""
                          response.send({ message: "Registered successfully!" });
                          connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
                            connection
                          );
                        }
                      })
                  }
                }
              );
            }
          );
        }
      }
    }
  );
};

exports.organizationEdit = function (request, response) {
  const connection =
    connectionProvider.mysqlConnectionStringProvider.getMysqlConnection();
  function getNumericalValue(tools) {
    const hasDomo = tools.includes("DOMO");
    const hasPowerBI = tools.includes("PowerBI");
    const hasTableau = tools.includes("Tableau");

    // Determine the numerical value based on combinations
    if (hasDomo && hasPowerBI && hasTableau) {
      return 7; // Domo, PowerBI, and Tableau
    } else if (hasDomo && hasPowerBI) {
      return 4; // Domo and PowerBI
    } else if (hasDomo && hasTableau) {
      return 5; // Domo and Tableau
    } else if (hasPowerBI && hasTableau) {
      return 6; // PowerBI and Tableau
    } else if (hasDomo) {
      return 1; // Domo only
    } else if (hasPowerBI) {
      return 2; // PowerBI only
    } else if (hasTableau) {
      return 3; // Tableau only
    } else {
      return 0; // None selected or invalid combination
    }
  }
  const selectedTools = request.body.selectedTools;
  const selectQuery =
    "update organization_info set company_name=?, platform_flag=? where id=?";
  const selectQueryPayload = [
    request.body.companyName,
    getNumericalValue(selectedTools),
    request.body.orgId,
  ];
  connection.query(
    selectQuery,
    selectQueryPayload,
    function (err, rows, fields) {
      if (err) {
        response.send(500, { error: err });
        connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
          connection
        );
      } else {
        response.send({ message: "Edited successfully!" });
        connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
          connection
        );
      }
    }
  );
};

exports.adminLogin = function (request, response) {
  const connection =
    connectionProvider.mysqlConnectionStringProvider.getMysqlConnection();
  const selectQuery =
    "select a.*, o.company_name, o.platform_flag from admin_info a inner join organization_info o on a.organisation_id=o.id where a.work_email=? and o.company_name=? and o.status=?";
  const selectQueryPayload = [
    request.body.workEmail,
    request.body.companyName.toLowerCase(),
    1,
  ];
  connection.query(
    selectQuery,
    selectQueryPayload,
    function (err, rows, fields) {
      if (err) {
        console.log("Error", err);
        response.status(500).send({ error: err });
        connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
          connection
        );
      }

      if (rows.length) {
        if (rows[0].password == null) {
          response.status(401).send("Password not set yet");
          connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
            connection
          );
        } else {
          const isAuthenticated = bcrypt.compareSync(
            request.body.password,
            rows[0].password
          );
          if (isAuthenticated) {
            const resToSend = {
              firstName: rows[0].first_name,
              lastName: rows[0].last_name,
              workEmail: rows[0].work_email,
              phone: rows[0].phone,
              jobTitle: rows[0].job_title,
              organisationId: rows[0].organisation_id,
              adminId: rows[0].id,
              role: rows[0].role,
              companyName: rows[0].company_name,
              department: rows[0].department,
              location: rows[0].location,
              platformFlag: rows[0].platform_flag,
            };
            const token = jwt.sign(resToSend, process.env.SECRET_KEY, {
              expiresIn: "20m",
            });
            response.send(token);
            connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
              connection
            );
          } else {
            response.send("Invalid Credentials");
            connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
              connection
            );
          }
        }
      } else {
        response.send("User not found");
        connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
          connection
        );
      }
    }
  );
};

exports.getAllOrganisations = function (req, res) {
  const connection =
    connectionProvider.mysqlConnectionStringProvider.getMysqlConnection();
  const query = `select o.*, a.count from organization_info o left join 
  (select organisation_id, count(*) as count from admin_info group by organisation_id) a 
  on o.id = a.organisation_id where o.id != 1`;
  connection.query(query, function (err, rows, fields) {
    if (err) {
      response.send(500, { error: err });
      connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
        connection
      );
    }
    if (rows.length) {
      res.json({ orgs: rows });
      connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
        connection
      );
    } else {
      res.send("No Organisation found");
      connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
        connection
      );
    }
  });
};

exports.changeOrgStatus = function (req, res) {
  const orgId = req.params.orgId;
  // {status:enable/disable}
  const status = req.body.status;
  const setStatus = status == "enable" ? 1 : 0;
  const connection =
    connectionProvider.mysqlConnectionStringProvider.getMysqlConnection();
  const query = "update organization_info set status = ? where id = ?";
  const payload = [setStatus, orgId];
  connection.query(query, payload, function (err, rows, fields) {
    if (err) {
      response.send(500, { error: err });
      connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
        connection
      );
    }
    res.send("Status successfully set");
    connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
      connection
    );
  });
};

exports.getOrgInfoById = async function (req, res) {
  const orgId = req.params.orgId;
  const connection =
    connectionProvider.mysqlConnectionStringProvider.getMysqlConnection();
  const query = "select * from organization_info  where id = ?";
  const query1 =
    "select a.first_name, a.last_name, a.work_email, a.organisation_id, a.phone, a.job_title, a.department, a.location, a.created_by, o.company_name from admin_info a inner join organization_info o on o.id = a.organisation_id  where organisation_id = ? and role=?";
  const payload = [orgId, 1];
  connection.query(query, payload, function (err, rows, fields) {
    if (err) {
      res.send(500, { error: err });
      connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
        connection
      );
    } else {
      connection.query(query1, payload, function (err, rows1, fields) {
        if (err) {
          res.send(500, { error: err });
          connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
            connection
          );
        } else {
          res.json({
            orgInfo: rows,
            adminInfo: rows1,
          });
          connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
            connection
          );
        }
      });
    }
  });
};


// --------------Function to Save crendentials for different Platforms Start

exports.saveClientConfiguration = async function (req, res) {
  const connection =
    connectionProvider.mysqlConnectionStringProvider.getMysqlConnection();
  const queryStatement =
    "insert into client_info (admin_client_id,admin_client_secret,org_id,admin_id) values (?,?,?,?)";
  const payload = [
    req.body.adminClientId.trim(),
    req.body.adminClientSecret.trim(),
    req.body.userDetails.organisationId,
    req.body.userDetails.adminId,
  ];
  connection.query(queryStatement, payload, function (err, rows, fields) {
    if (err && err.code == "ER_DUP_ENTRY") {
      res.status(409).send("Duplicate Entry");
      connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
        connection
      );
    } else if (err) {
      res.status(500).send("Internal Server Error");
      connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
        connection
      );
    } else {
      res.json({ message: "saved" });
      connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
        connection
      );
    }
  });
};

exports.savePowerbiClientConfiguration = async function (req, res) {
  const connection =
    connectionProvider.mysqlConnectionStringProvider.getMysqlConnection();
  const queryStatement =
    "insert into client_info_powerbi (admin_client_id,admin_client_secret,admin_tenant_id,org_id,admin_id) values (?,?,?,?,?)";
  const payload = [
    req.body.adminClientId.trim(),
    req.body.adminClientSecret.trim(),
    req.body.adminTenantId.trim(),
    req.body.userDetails.organisationId,
    req.body.userDetails.adminId,
  ];
  connection.query(queryStatement, payload, function (err, rows, fields) {
    if (err && err.code == "ER_DUP_ENTRY") {
      res.status(409).send("Duplicate Entry");
      connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
        connection
      );
    } else if (err) {
      res.status(500).send("Internal Server Error");
      connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
        connection
      );
    } else {
      res.json({ message: "saved" });
      connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
        connection
      );
    }
  });
};

exports.saveTableauClientConfiguration = async function (req, res) {
  const connection =
    connectionProvider.mysqlConnectionStringProvider.getMysqlConnection();
  const queryStatement =
    "insert into client_info_tableau (app_client_id,app_secret_id,app_secret_value,admin_username,org_id,admin_id) values (?,?,?,?,?,?)";
  const payload = [
    req.body.appClientId.trim(),
    req.body.appSecretId.trim(),
    req.body.appSecretValue.trim(),
    req.body.adminUsername.trim(),
    req.body.userDetails.organisationId,
    req.body.userDetails.adminId,
  ];
  connection.query(queryStatement, payload, function (err, rows, fields) {
    if (err && err.code == "ER_DUP_ENTRY") {
      res.status(409).send("Duplicate Entry");
      connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
        connection
      );
    } else if (err) {
      res.status(500).send("Internal Server Error");
      connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
        connection
      );
    } else {
      res.json({ message: "saved" });
      connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
        connection
      );
    }
  });
};

// ---------------Function to Save crendentials for different Platforms End


// --------------Function to Update crendentials for different Platforms Start

exports.updateClientConfiguration = async function (req, res) {
  const connection =
    connectionProvider.mysqlConnectionStringProvider.getMysqlConnection();
  const queryStatement =
    "update client_info set admin_client_id = ? , admin_client_secret = ? where org_id = ? and admin_id = ?";
  const payload = [
    req.body.adminClientId.trim(),
    req.body.adminClientSecret.trim(),
    req.body.userDetails.organisationId,
    req.body.userDetails.adminId,
  ];
  connection.query(queryStatement, payload, function (err, rows, fields) {
    if (err && err.code == "ER_DUP_ENTRY") {
      res.status(409).send("Duplicate Entry");
      connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
        connection
      );
    } else if (err) {
      res.status(500).send("Internal Server Error");
      connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
        connection
      );
    } else {
      res.json({ message: "updated" });
      connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
        connection
      );
    }
  });
};

exports.updatePowerbiClientConfiguration = async function (req, res) {
  const connection =
    connectionProvider.mysqlConnectionStringProvider.getMysqlConnection();
  const queryStatement =
    "update client_info_powerbi set admin_client_id = ? , admin_client_secret = ?, admin_tenant_id = ? where org_id = ? and admin_id = ?";
  const payload = [
    req.body.adminClientId.trim(),
    req.body.adminClientSecret.trim(),
    req.body.adminTenantId.trim(),
    // req.body.powerbiUsername.trim(),
    // req.body.powerbiPassword.trim(),
    req.body.userDetails.organisationId,
    req.body.userDetails.adminId,
  ];
  connection.query(queryStatement, payload, function (err, rows, fields) {
    if (err && err.code == "ER_DUP_ENTRY") {
      res.status(409).send("Duplicate Entry");
      connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
        connection
      );
    } else if (err) {
      console.log("ERR", err);
      res.status(500).send("Internal Server Error");
      connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
        connection
      );
    } else {
      res.json({ message: "updated" });
      connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
        connection
      );
    }
  });
};

exports.updateTableauClientConfiguration = async function (req, res) {
  const connection =
    connectionProvider.mysqlConnectionStringProvider.getMysqlConnection();
  const queryStatement =
    "update client_info_tableau set app_client_id = ? , app_secret_id = ?, app_secret_value = ?, admin_username = ? where org_id = ? and admin_id = ?";
  const payload = [
    req.body.appClientId.trim(),
    req.body.appSecretId.trim(),
    req.body.appSecretValue.trim(),
    req.body.adminUsername.trim(),
    req.body.userDetails.organisationId,
    req.body.userDetails.adminId,
  ];
  connection.query(queryStatement, payload, function (err, rows, fields) {
    if (err && err.code == "ER_DUP_ENTRY") {
      res.status(409).send("Duplicate Entry");
      connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
        connection
      );
    } else if (err) {
      console.log("ERR", err);
      res.status(500).send("Internal Server Error");
      connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
        connection
      );
    } else {
      res.json({ message: "updated" });
      connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
        connection
      );
    }
  });
};

// --------------Function to Update crendentials for different Platforms End


exports.getSuperAdminDetails = async function (req, res) {
  const connection =
    connectionProvider.mysqlConnectionStringProvider.getMysqlConnection();
  const query =
    "select id, first_name, last_name from admin_info where organisation_id = ? and created_by = 0";
  const orgId = [req.body.userDetails.organisationId];

  connection.query(query, orgId, function (err, rows, fields) {
    if (err) {
      res.status(500).send("Internal Server Error");
      connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
        connection
      );
    } else {
      res.status(200).json({ superAdmin: rows[0] });
      connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
        connection
      );
    }
  });
};



exports.askQuestionForDOMO = async (req, res) => {
  try {
    /* ───────────────────── 1) Validate input ───────────────────── */
    const { adminId } = req.body.userDetails || {};
    const { dashboardId, question } = req.body;
    if (!adminId) return res.status(400).json({ error: "adminId is required." });
    if (!dashboardId) return res.status(400).json({ error: "dashboardId is required." });
    if (!question || typeof question !== "string" || !question.trim())
      return res.status(400).json({ error: "A valid question is required." });

    /* ───────────────────── 2) Get Domo token ───────────────────── */
    const domoToken = await getDomoAccessToken(dashboardId);
    if (!domoToken)
      return res.status(500).json({ error: "Failed to get Domo access token." });

    /* ───────────────── 3) Lookup datasetId & prompts ───────────── */
    let datasetId, queryPrompt, summaryPrompt, graphPrompt;
    try {
      ({ datasetId, queryPrompt, summaryPrompt, graphPrompt } =
        await getDomoDatasetId(dashboardId));
    } catch (err) {
      return res.status(404).json({ error: err.message });
    }

    /* ─────────────────── 4) Fetch dataset schema ───────────────── */
    const schemaResp = await axios.get(
      `https://api.domo.com/v1/datasets/${datasetId}`,
      { headers: { Accept: "application/json", Authorization: `Bearer ${domoToken}` } }
    );
    const cols = schemaResp.data.schema?.columns || [];
    const schemaPreview = cols.map((c) => ({ columnName: c.name, dataType: c.type }));

    /* ────────────────── 5) Ask OpenAI to generate SQL ──────────── */
    const sqlGenPrompt = `
You are a Domo SQL expert.
Dataset columns (only these exist):
${JSON.stringify(schemaPreview, null, 2)}

The user has asked: "${question}"

Follow these instructions:
${queryPrompt.trim()}

Be sure to:
- Use only the columns listed above.
- Reference the dataset by its ID in backticks in the FROM clause, e.g. FROM \`${datasetId}\`.
- Use MySQL-style date functions (e.g. CURDATE(), DATE_SUB(... INTERVAL ...), YEAR(), MONTH(), QUARTER()); do NOT use DATEADD, DATE_TRUNC, CURRENT_DATE or other unsupported functions.

Return **only** this JSON (no fences, no extra text):
{"sql": "SELECT ..."}
`.trim();

    const queryResp = await openai.chat.completions.create({
      model: "gpt-4o-mini",
      messages: [{ role: "user", content: sqlGenPrompt }],
      temperature: 0.2,
      max_tokens: 16384,
    });

    /* ─────────────── 6) Parse & sanitise the SQL ──────────────── */
    const rawSql = queryResp.choices[0].message.content.trim().replace(/^```json\s*|```$/g, "");
    let { sql } = JSON.parse(rawSql);
    sql = sql.trim().replace(/;$/, "");
    if (!/^SELECT/i.test(sql)) return res.status(400).json({ error: "Generated SQL must start with SELECT.", sql });
    if (/;/.test(sql)) return res.status(400).json({ error: "Multiple SQL statements are not allowed.", sql });
    sql = sql.replace(/FROM\s+table/gi, `FROM \`${datasetId}\``);

    /* optional last-N-years filter */
    const yearsMatch = question.match(/last\s+(\d+)\s+years?/i);
    if (yearsMatch && !/Sales_Year\s*(?:>=|>|BETWEEN|IN|=)/i.test(sql)) {
      const n = parseInt(yearsMatch[1], 10);
      const filter = `Sales_Year BETWEEN YEAR(CURDATE()) - ${n} AND YEAR(CURDATE()) - 1`;
      if (/WHERE/i.test(sql)) sql = sql.replace(/WHERE\s+/i, (m) => `${m}${filter} AND `);
      else sql = sql.replace(/(GROUP BY|ORDER BY)/i, `WHERE ${filter} $1`);
    }

    /* ─────────────── 7) Execute the SQL on Domo ──────────────── */
    let domoQueryResult;
    try {
      const execResp = await axios.post(
        `https://api.domo.com/v1/datasets/query/execute/${datasetId}`,
        { sql },
        {
          headers: {
            "Content-Type": "application/json",
            Accept: "application/json",
            Authorization: `Bearer ${domoToken}`,
          },
          validateStatus: (s) => s < 500,
        }
      );
      if (execResp.status >= 400)
        return res.status(400).json({ error: execResp.data.error || execResp.data, sql });

      domoQueryResult = execResp.data;
      if (Array.isArray(domoQueryResult.columns))
        domoQueryResult.columns = domoQueryResult.columns.map((name) => ({ name }));
    } catch (err) {
      return res.status(502).json({ error: "Problem executing SQL on Domo.", details: err.message });
    }

    /* ──────── 7.1 Fetch chart types & build mappings ──────────── */
    let chart_types = [];  // legacy list of names
    let chart_type_mappings = [];  // enriched objects
    try {
      const connection =
        connectionProvider.mysqlConnectionStringProvider.getMysqlConnection();
      const rows = await new Promise((resolve, reject) => {
        connection.query(
          "SELECT chart_name, chart_category, chart_structure FROM chart_types",
          (err, resRows) => {
            if (err) reject(err); else resolve(resRows);
            connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(connection);
          }
        );
      });

      const metadata = domoQueryResult.metadata || [];
      const columns = domoQueryResult.columns || [];
      const colIndex = Object.fromEntries(columns.map((c, i) => [c.name, i]));
      const dims = [];   // non-aggregated
      const vals = [];   // aggregated
      metadata.forEach((m, i) => (m.aggregated ? vals : dims).push(columns[i]?.name));
      const categoryCol = dims[0] || columns[0]?.name || "category";
      const valueCol = vals[0] || columns[1]?.name || "value";
      const substitute = (v) => (v === "category" ? categoryCol : v === "value" ? valueCol : v);
      const getVals = (field) =>
        domoQueryResult.rows.map((row) => row[colIndex[field]]);

      const resolveStruct = (struct) => {
        if (Array.isArray(struct)) {
          return struct.map((obj) => {
            const nameField = substitute(obj.name);
            const valueField = substitute(obj.value);
            return {
              nameField,
              valueField,
              nameValues: getVals(nameField),
              valueValues: getVals(valueField),
            };
          });
        }
        const out = Object.fromEntries(
          Object.entries(struct).map(([k, v]) => [k, substitute(v)])
        );
        if (out.xAxis) out.xValues = getVals(out.xAxis);
        if (out.yAxis) out.yValues = getVals(out.yAxis);
        if (out.visualMap) out.visualMapValues = getVals(out.visualMap);
        return out;
      };

      chart_type_mappings = rows.map((r) => ({
        chart_name: r.chart_name,
        chart_category: r.chart_category.trim(),
        mapping: resolveStruct(
          typeof r.chart_structure === "string"
            ? JSON.parse(r.chart_structure)
            : r.chart_structure
        ),
      }));

      chart_types = chart_type_mappings.map((c) => c.chart_name);
    } catch {
      /* leave arrays empty if DB fails */
    }


    /* ─────── 7.2  Recommend best charts with OpenAI ─────────── */

    async function getRecommendedCharts(chartTypes, questionTxt) {
      // build a short bullet list the model must choose from
      const chartList = chartTypes.map((n) => `- ${n}`).join("\n");

      const recPrompt = `
You are a seasoned data-visualisation consultant.

User question:
"${questionTxt}"

Available chart types (choose only from this list):
${chartList}

Return the **two best** chart types, exactly as they appear above.

Return ONLY this JSON (no markdown, no commentary):
{ "recommendations": ["Chart Name A", "Chart Name B"] }
`.trim();

      const recResp = await openai.chat.completions.create({
        model: "gpt-4o-mini",
        messages: [{ role: "user", content: recPrompt }],
        temperature: 0,
        max_tokens: 128,
      });

      try {
        const cleaned = recResp.choices[0].message.content
          .trim()
          .replace(/^```json\s*|```$/g, "");

        const { recommendations } = JSON.parse(cleaned);

        // normalise case and collapse white-space for matching
        const normalise = (s) => s.toLowerCase().replace(/\s+/g, " ").trim();

        const legal = chartTypes.map(normalise);
        return (Array.isArray(recommendations) ? recommendations : [])
          .map(normalise)
          .filter((n) => legal.includes(n))
          .map((n) => chartTypes[legal.indexOf(n)]); // restore original casing
      } catch {
        return [];
      }
    }

    const picked = await getRecommendedCharts(chart_types, question);

    const finalChartNames =
      picked.length >= 2 ? picked.slice(0, 2) : chart_types.slice(0, 2);

    chart_type_mappings = chart_type_mappings
      .filter((m) => finalChartNames.includes(m.chart_name))
      .map((m) => ({ ...m, recommended: true }));

    chart_types = finalChartNames;
    /* ─────── End 7.2 ───────────────────────────────────────── */


    /* ─────────────── 8) Ask OpenAI for explanation only ───────── */
    const explanationPrompt = `
You are a DOMO expert analyst.
We have the following data from a Domo query:
${JSON.stringify(domoQueryResult, null, 2)}

The user question was: "${question}"

Provide a concise explanation with actual numbers.

Return **only** this JSON:
{ "explanation": "bullet points here" }
`.trim();

    const explainResp = await openai.chat.completions.create({
      model: "gpt-4o-mini",
      messages: [{ role: "user", content: explanationPrompt }],
      temperature: 0.4,
      max_tokens: 4096,
    });
    const { explanation } = JSON.parse(
      explainResp.choices[0].message.content.trim().replace(/^```json\s*|```$/g, "")
    );

    /* ────────────── 8.1) Ask OpenAI for insights ──────────────── */
    const insightsPrompt = `
You are a DOMO expert analyst.
We have the following data from a Domo query:
${JSON.stringify(domoQueryResult, null, 2)}

Provide actionable business insights in bullets.

Return **only**:
{ "insights": "• line\\n• line" }
`.trim();

    const insightsResp = await openai.chat.completions.create({
      model: "gpt-4o-mini",
      messages: [{ role: "user", content: insightsPrompt }],
      temperature: 0.4,
      max_tokens: 4096,
    });
    const { insights } = JSON.parse(
      insightsResp.choices[0].message.content.trim().replace(/^```json\s*|```$/g, "")
    );

    /* ─────────────── 9) Clean lists ───────────────────────────── */
    const clean = (arr) => arr.map((l) => l.replace(/^\s*(?:[-•]\s*|\d+\.\s*)/, ""));
    const expArr = Array.isArray(explanation) ? explanation : explanation.split("\n");
    const insArr = Array.isArray(insights) ? insights : insights.split("\n");
    const expl = clean(expArr.filter(Boolean));
    let ins = clean(insArr.filter(Boolean));
    if (ins.length > 10) ins = ins.slice(0, 10);

    /* ─────────────── 10) Respond ──────────────────────────────── */
    return res.json({
      domoResult: domoQueryResult,
      explanation: expl,
      insights: ins,
      chart_types,                 // legacy simple array
      chart_type_mappings,         // enriched mappings incl. value arrays
      query: sql,
    });

  } catch (err) {
    console.error("askQuestionForDOMO error:", err);
    return res.status(500).json({ error: err.message || "Internal Server Error" });
  }
};




// exports.saveDashboardDetails = async function (req, res) {
//   const connection =
//     connectionProvider.mysqlConnectionStringProvider.getMysqlConnection();

//   // 1) Does the dashboard already exist?
//   const existsSql = "SELECT 1 FROM dashboard_info WHERE dashboard_embed_id = ?";
//   connection.query(existsSql, req.body.dashboardEmbedId, function (err, rows) {
//     if (err) {
//       res.status(500).send("Internal Server Error");
//       connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(connection);
//       return;
//     }
//     if (rows.length) {
//       res.status(200).json({ message: "Dashboard already exists" });
//       connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(connection);
//       return;
//     }

//     // 2) Insert into dashboard_info
//     const infoSql = `
//       INSERT INTO dashboard_info
//         (dashboard_name, dashboard_embed_id, org_id, admin_id, trusted_attribute, dashboard_platform_flag)
//       VALUES (?,?,?,?,?,?)
//     `;
//     const infoPayload = [
//       req.body.dashboardName,
//       req.body.dashboardEmbedId,
//       req.body.userDetails.organisationId,
//       req.body.userDetails.adminId,
//       0,
//       0,
//     ];

//     connection.query(infoSql, infoPayload, function (err, infoResult) {
//       if (err) {
//         res.status(500).send("Internal Server Error");
//         connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(connection);
//         return;
//       }

//       // 3) Insert into dashboard_and_asset_info
//       const assetSql = `
//         INSERT INTO dashboard_and_asset_info
//           (dashboard_info_id, dataset, query_prompt, summary_prompt, graph_prompt, accountId, warehouse_name, tables_name, schema_name)
//         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
//       `;
//       const assetPayload = [
//         infoResult.insertId,
//         req.body.database,
//         req.body.queryPrompt ?? null,   // Prompts for query generation
//         req.body.summaryPrompt ?? null,   // Prompts for summarizing the data
//         req.body.graphPrompt ?? null,
//         req.body.accountId ?? null,
//         req.body.warehouse ?? null,
//         req.body.table ?? null,
//         req.body.schema ?? null,
//       ];

//       connection.query(assetSql, assetPayload, function (err) {
//         if (err) {
//           res.status(500).send("Internal Server Error");
//         } else {
//           res.json({ message: "saved", insertId: infoResult.insertId });
//         }
//         connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(connection);
//       });
//     });
//   });
// };



/* ------------------------------------------------------------------ */
/*  editQueryForDOMO  — run *user-edited* SQL and do the whole flow   */
/* ------------------------------------------------------------------ */
exports.editQueryForDOMO = async (req, res) => {
  try {
    /* ────────────── 1) Validate input ────────────── */
    const { adminId } = req.body.userDetails || {};
    const { dashboardId, query } = req.body;
    if (!adminId) return res.status(400).json({ error: "adminId is required." });
    if (!dashboardId) return res.status(400).json({ error: "dashboardId is required." });
    if (!query || typeof query !== "string" || !query.trim())
      return res.status(400).json({ error: "SQL query is required." });
    console.log("🪵 Step 1: validated input");

    /* ────────────── 2) Domo token ────────────── */
    const domoToken = await getDomoAccessToken(dashboardId);
    if (!domoToken)
      return res.status(500).json({ error: "Failed to get Domo access token." });

    /* ────────────── 3) datasetId & prompts ────────────── */
    const { datasetId, summaryPrompt } = await getDomoDatasetId(dashboardId);

    /* ────────────── 4) Sanitise user SQL ────────────── */
    let sql = query
      .replace(/^```(?:sql)?\s*|```$/gi, "")
      .trim()
      .replace(/;$/, "");
    if (!/^SELECT/i.test(sql))
      return res.status(400).json({ error: "SQL must start with SELECT." });
    if (/;/.test(sql))
      return res.status(400).json({ error: "Multiple SQL statements are not allowed." });
    sql = sql.replace(/FROM\s+table/gi, `FROM \`${datasetId}\``);
    console.log("🪵 Step 4: final SQL →\n", sql);

    /* ────────────── 5) Execute SQL on Domo ────────────── */
    const execResp = await axios.post(
      `https://api.domo.com/v1/datasets/query/execute/${datasetId}`,
      { sql },
      {
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
          Authorization: `Bearer ${domoToken}`,
        },
        validateStatus: (s) => s < 500,
      }
    );
    if (execResp.status >= 400)
      return res.status(400).json({
        error: `SQL execution failed: ${execResp.data.error || JSON.stringify(execResp.data)}`,
        sql,
      });

    let domoQueryResult = execResp.data;
    if (Array.isArray(domoQueryResult.columns))
      domoQueryResult.columns = domoQueryResult.columns.map((c) =>
        typeof c === "string" ? { name: c } : c
      );
    console.log("🪵 Step 5: domo result rows/cols →",
      domoQueryResult.numRows, domoQueryResult.numColumns);

    /* ────────────── 6) Build chart mappings (same as ask) ────────────── */
    let chart_types = [];
    let chart_type_mappings = [];
    try {
      const connection =
        connectionProvider.mysqlConnectionStringProvider.getMysqlConnection();
      const rows = await new Promise((resolve, reject) => {
        connection.query(
          "SELECT chart_name, chart_category, chart_structure FROM chart_types",
          (err, resRows) => {
            if (err) reject(err); else resolve(resRows);
            connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(connection);
          }
        );
      });

      const metadata = domoQueryResult.metadata || [];
      const columns = domoQueryResult.columns || [];
      const colIndex = Object.fromEntries(columns.map((c, i) => [c.name, i]));
      const dims = [], vals = [];
      metadata.forEach((m, i) => (m.aggregated ? vals : dims).push(columns[i]?.name));
      const categoryCol = dims[0] || columns[0]?.name || "category";
      const valueCol = vals[0] || columns[1]?.name || "value";
      const sub = (v) => v === "category" ? categoryCol : v === "value" ? valueCol : v;
      const getVals = f => domoQueryResult.rows.map(r => r[colIndex[f]]);

      const resolveStruct = (s) => {
        if (Array.isArray(s)) {
          return s.map(o => {
            const nf = sub(o.name), vf = sub(o.value);
            return { nameField: nf, valueField: vf, nameValues: getVals(nf), valueValues: getVals(vf) };
          });
        }
        const out = Object.fromEntries(Object.entries(s).map(([k, v]) => [k, sub(v)]));
        if (out.xAxis) out.xValues = getVals(out.xAxis);
        if (out.yAxis) out.yValues = getVals(out.yAxis);
        if (out.visualMap) out.visualMapValues = getVals(out.visualMap);
        if (Array.isArray(out.data)) {
          out.data = out.data.map(d => {
            const nf = sub(d.name), vf = sub(d.value);
            return { nameField: nf, valueField: vf, nameValues: getVals(nf), valueValues: getVals(vf) };
          });
        }
        return out;
      };

      chart_type_mappings = rows.map(r => ({
        chart_name: r.chart_name,
        chart_category: r.chart_category.trim(),
        mapping: resolveStruct(typeof r.chart_structure === "string" ? JSON.parse(r.chart_structure) : r.chart_structure)
      }));
      chart_types = chart_type_mappings.map(c => c.chart_name);
    } catch {/* ignore DB errors */ }

    console.log("🪵 Step 6: chart types from DB →", chart_types);

    /* 1×1 dataset → disable charts */
    if (domoQueryResult.numRows === 1 && domoQueryResult.numColumns === 1) {
      chart_types = []; chart_type_mappings = [];
    }

    /* ────── 6.1 Let OpenAI pick the best three charts ────── */
    async function getRecommendedCharts(chartTypes, questionTxt) {
      if (chartTypes.length === 0) return [];
      const list = chartTypes.map(n => `- ${n}`).join("\n");
      const prompt = `
You are a seasoned data-visualisation consultant.

User question:
"${questionTxt}"

Choose the best three charts from this list:
${list}

Return ONLY JSON:
{ "recommendations":["A","B","C"] }
`.trim();

      const resp = await openai.chat.completions.create({
        model: "gpt-4o-mini",
        messages: [{ role: "user", content: prompt }],
        temperature: 0,
        max_tokens: 128
      });
      let cleaned = resp.choices[0].message.content.trim().replace(/^```json\s*|```$/g, "");
      const { recommendations = [] } = JSON.parse(cleaned);
      const norm = s => s.toLowerCase().replace(/\s+/g, " ").trim();
      const legal = chartTypes.map(norm);
      const picks = (recommendations || [])
        .map(norm)
        .filter(n => legal.includes(n))
        .map(n => chartTypes[legal.indexOf(n)]);
      return picks.length === 3 ? picks : chartTypes.slice(0, 3);
    }

    const finalChartNames =
      chart_types.length ? await getRecommendedCharts(chart_types, sql) : [];

    chart_type_mappings = chart_type_mappings
      .filter(m => finalChartNames.includes(m.chart_name))
      .map(m => ({ ...m, recommended: true }));
    chart_types = finalChartNames;

    console.log("🪵 Step 6.2: finalChartNames →", finalChartNames);

    /* ────────────── 7) Explanation & insights prompts ────────────── */
    const statsText = (() => {                       // quick numeric stats for prompt
      const nums = (domoQueryResult.metadata || [])
        .map((m, i) => ({ i, t: m.type }))
        .filter(o => ["DOUBLE", "DECIMAL", "FLOAT", "INTEGER", "LONG"].includes(o.t))
        .map(o => o.i);
      if (!nums.length) return "(no numeric columns)";
      return nums.map(i => {
        const name = domoQueryResult.columns[i].name;
        const v = domoQueryResult.rows.map(r => +r[i] || 0);
        return `${name}: min=${Math.min(...v)}, max=${Math.max(...v)}, avg=${(v.reduce((a, b) => a + b, 0) / v.length).toFixed(2)}`;
      }).join(" | ");
    })();

    const explainPrompt = `
You are a DOMO expert analyst.
We have the following data from a Domo query:

Query executed:
${sql}

Returned ${domoQueryResult.numRows} rows & ${domoQueryResult.numColumns} columns
Numeric stats: ${statsText}

Provide a concise explanation with actual numbers.

Return **only**:
{ "explanation": "bullet points here" }
`.trim();

    const explainResp = await openai.chat.completions.create({
      model: "gpt-4o-mini",
      messages: [{ role: "user", content: explainPrompt }],
      temperature: .4,
      max_tokens: 1024
    });
    let expRaw = explainResp.choices[0].message.content.trim().replace(/^```json\s*|```$/g, "");
    let { explanation } = JSON.parse(expRaw);

    const insightsPrompt = `
You are a DOMO expert analyst.
Data:
${JSON.stringify(domoQueryResult, null, 2)}

Give deep business insights.
Return ONLY JSON:
{ "insights":"• x\\n• y" }
`.trim();

    const insResp = await openai.chat.completions.create({
      model: "gpt-4o-mini",
      messages: [{ role: "user", content: insightsPrompt }],
      temperature: .4,
      max_tokens: 1024
    });
    let insRaw = insResp.choices[0].message.content.trim().replace(/^```json\s*|```$/g, "");
    let { insights } = JSON.parse(insRaw);

    /* clean bullets */
    const clean = a => a.map(l => l.replace(/^\s*(?:[-•]|\d+\.)\s*/, ""));
    if (typeof explanation === "string") explanation = explanation.split("\n");
    if (typeof insights === "string") insights = insights.split("\n");
    explanation = clean(explanation.filter(Boolean));
    insights = clean(insights.filter(Boolean)).slice(0, 10);

    /* ────────────── 8) Respond ────────────── */
    console.log("🪵 Step 8: sending payload", { chart_types });
    return res.json({
      domoResult: domoQueryResult,
      explanation,
      insights,
      chart_types,
      chart_type_mappings,
      query: sql,
    });

  } catch (err) {
    console.error("Error in editQueryForDOMO:", err);
    return res.status(500).json({ error: err.message || "Internal Server Error" });
  }
};



// exports.saveTableauDashboardDetails = async function (req, res) {
//   const connection =
//     connectionProvider.mysqlConnectionStringProvider.getMysqlConnection();
//   const query = "select * from dashboard_info where dashboard_embed_id = ?";
//   const load = req.body.dashboardEmbedLink;

//   connection.query(query, load, function (err, rows, fields) {
//     if (err) {
//       res.status(500).send("Internal Server Error");
//       connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
//         connection
//       );
//     }
//     if (rows.length) {
//       res.status(200).json({ message: "Dashboard already exixts" });
//       connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
//         connection
//       );
//     } else {
//       const queryStatement =
//         "insert into dashboard_info (dashboard_name,dashboard_embed_id,org_id,admin_id,trusted_attribute,dashboard_platform_flag) values (?,?,?,?,?,?)";
//       const payload = [
//         req.body.dashboardName,
//         req.body.dashboardEmbedLink,
//         req.body.userDetails.organisationId,
//         req.body.userDetails.adminId,
//         0,
//         2,
//       ];
//       connection.query(queryStatement, payload, function (err, rows, fields) {
//         if (err) {
//           res.status(500).send("Internal Server Error");
//           connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
//             connection
//           );
//         }
//         var insertId = rows.insertId;
//         res.json({ message: "saved", insertId });
//         connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
//           connection
//         );
//       });
//     }
//   });
// };


// exports.savePowerbiDashboardDetailsWithSingleRole = async function (req, res) {
//   const connection =
//     connectionProvider.mysqlConnectionStringProvider.getMysqlConnection();
//   const query = "select * from dashboard_info where dashboard_embed_id = ?";
//   const load = req.body.reportId;

//   connection.query(query, load, function (err, rows, fields) {
//     if (err) {
//       res.status(500).send("Internal Server Error");
//       connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
//         connection
//       );
//     }
//     if (rows.length) {
//       res.status(200).json({ message: "Dashboard already exixts" });
//       connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
//         connection
//       );
//     } else {
//       const queryStatement =
//         "insert into dashboard_info (dashboard_name,dashboard_embed_id,org_id,admin_id,trusted_attribute,workspace_id,dashboard_platform_flag,single_role) values (?,?,?,?,?,?,?,?)";
//       const payload = [
//         req.body.dashboardName,
//         req.body.reportId,
//         req.body.userDetails.organisationId,
//         req.body.userDetails.adminId,
//         0,
//         req.body.workspaceId,
//         1,
//         req.body.dashboardRole,
//       ];
//       connection.query(queryStatement, payload, function (err, rows, fields) {
//         if (err) {
//           res.status(500).send("Internal Server Error");
//           connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
//             connection
//           );
//         }
//         var insertId = rows.insertId;
//         const queryStatement1 = `INSERT INTO dashboard_and_asset_info
//           (dashboard_info_id, dataset, query_prompt, summary_prompt, graph_prompt, accountId, warehouse_name,tables_name,schema_name)
//         VALUES (?,?,?,?,?,?,?,?,?)
//       `;
//         const payload1 = [
//           insertId,
//           req.body.database,
//           req.body.queryPrompt ?? null,
//           req.body.summaryPrompt ?? null,
//           req.body.graphPrompt ?? null,
//           req.body.accountId ?? null,
//           req.body.warehouse_name ?? null,
//           req.body.tables_name ?? null,
//           req.body.schema_name ?? null,
//         ];
//         connection.query(
//           queryStatement1,
//           payload1,
//           function (err, rows, fields) {
//             if (err) {
//               res.status(500).send("Internal Server Error");
//               connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
//                 connection
//               );
//             } else {
//               res.json({ message: "saved", insertId });
//               connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
//                 connection
//               );
//             }
//           });
//       });
//     }
//   });
// };

// exports.savePowerbiDashboardDetailsWithDynamicRole = async function (req, res) {
//   const jsonBody = JSON.parse(req.body.jsonData);
//   const dashboardName = jsonBody.dashboardName;
//   const reportId = jsonBody.reportId;
//   const organisationId = req.body.userDetails.organisationId;
//   const adminId = req.body.userDetails.adminId;
//   const workspaceId = jsonBody.workspaceId;
//   console.log(reportId);
//   let successCount = 0;
//   let failCount = 0;
//   let path = req.file.path;
//   var workbook = XLSX.readFile(path);
//   var sheet_name_list = workbook.SheetNames;
//   let jsonData = XLSX.utils.sheet_to_json(workbook.Sheets[sheet_name_list[0]]);
//   if (jsonData[0].Roles == "" && jsonData[0].Email == "") {
//     return res.status(400).json({
//       success: false,
//       message: "xml sheet has no data",
//     });
//   }
//   const connection =
//     connectionProvider.mysqlConnectionStringProvider.getMysqlConnection();
//   const query = "select * from dashboard_info where dashboard_embed_id = ?";
//   const load = reportId;
//   connection.query(query, load, function (err, rows, fields) {
//     if (err) {
//       console.log("ERR", err);
//       res.status(500).send("Internal Server Error");
//       connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
//         connection
//       );
//     }
//     if (rows?.length) {
//       res.status(200).json({ message: "Dashboard already exixts" });
//       connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
//         connection
//       );
//     } else {
//       const queryStatement =
//         "insert into dashboard_info (dashboard_name,dashboard_embed_id,org_id,admin_id,trusted_attribute,workspace_id,dashboard_platform_flag) values (?,?,?,?,?,?,?)";
//       const payload = [
//         dashboardName,
//         reportId,
//         organisationId,
//         adminId,
//         1,
//         workspaceId,
//         1,
//       ];
//       connection.query(queryStatement, payload, function (err, rows, fields) {
//         if (err) {
//           res.status(500).send("Internal Server Error");
//           connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
//             connection
//           );
//         } else {
//           var insertId = rows.insertId;
//           const queryStatement1 = `INSERT INTO dashboard_and_asset_info
//           (dashboard_info_id, dataset, query_prompt, summary_prompt, graph_prompt, accountId, warehouse_name, tables_name, schema_name)
//         VALUES (?,?,?,?,?,?,?,?,?)
//       `;
//           const payload1 = [
//             insertId,
//             req.body.database,
//             req.body.queryPrompt ?? null,
//             req.body.summaryPrompt ?? null,
//             req.body.graphPrompt ?? null,
//             req.body.accountId ?? null,
//             req.body.warehouse_name ?? null,
//             req.body.tables_name ?? null,
//             req.body.schema_name ?? null,
//           ];
//           connection.query(
//             queryStatement1,
//             payload1,
//             function (err, rows, fields) {
//               if (err) {
//                 res.status(500).send("Internal Server Error");
//                 connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
//                   connection
//                 );
//               } else {
//                 const insertValues = [];
//                 const selectQuery =
//                   "select * from powerbi_dashboards_user_roles where dashboard_id = ? and user_email = ?";
//                 const insertQuery =
//                   "insert into powerbi_dashboards_user_roles (dashboard_id,user_email,roles) values ?";
//                 jsonData.forEach((e) => {
//                   // let pass = companyName.slice(0, 2) + e.lastName.slice(0, 2) + "@123";
//                   // const hash = bcrypt.hashSync(pass, 10);
//                   let selectQueryPayload = [insertId, e.Email];
//                   connection.query(
//                     selectQuery,
//                     selectQueryPayload,
//                     function (err, rows, fields) {
//                       if (err) {
//                         failCount = failCount + 1;
//                         connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
//                           connection
//                         );
//                         if (failCount + successCount == jsonData.length) {
//                           res.status(200).json({
//                             totalRecords: jsonData.length,
//                             failCount: failCount,
//                             successCount: successCount,
//                           });
//                         }
//                       }
//                       if (rows.length) {
//                         failCount = failCount + 1;
//                         if (failCount + successCount == jsonData.length) {
//                           res.status(200).json({
//                             totalRecords: jsonData.length,
//                             failCount: failCount,
//                             successCount: successCount,
//                           });
//                         }
//                       } else {
//                         insertValues.push([insertId, e.Email, e.Roles]);
//                         successCount = successCount + 1;
//                         if (failCount + successCount == jsonData.length) {
//                           if (connection) {
//                             connection.query(
//                               insertQuery,
//                               [insertValues],
//                               function (err, rows1, fields) {
//                                 if (err) {
//                                   failCount = failCount + insertValues.length;
//                                 } else {
//                                   res.status(200).json({
//                                     totalRecords: jsonData.length,
//                                     failCount: failCount,
//                                     successCount: successCount,
//                                     insertId: insertId,
//                                   });
//                                   connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
//                                     connection
//                                   );
//                                 }
//                               }
//                             );
//                           }
//                         }
//                       }
//                     }
//                   );
//                 });
//               }
//             });
//         }
//       });
//     }
//   });
//   await unlinkAsync(path);
// };

// exports.updatePowerbiDashboardDetailsWithDynamicRole = async function (
//   req,
//   res
// ) {
//   const dashboardId = req.params.dashboardId;
//   const jsonBody = JSON.parse(req.body.jsonData);
//   const dashboardName = jsonBody.dashboardName;
//   const reportId = jsonBody.reportId;
//   const organisationId = req.body.userDetails.organisationId;
//   const adminId = req.body.userDetails.adminId;
//   const workspaceId = jsonBody.workspaceId;
//   // console.log("FILE", req.file);
//   let successCount = 0;
//   let failCount = 0;
//   if (req.file) {
//     var path = req.file?.path;
//     var workbook = XLSX.readFile(path);
//     var sheet_name_list = workbook.SheetNames;
//     var jsonData = XLSX.utils.sheet_to_json(
//       workbook.Sheets[sheet_name_list[0]]
//     );
//     if (jsonData[0].Roles == "" && jsonData[0].Email == "") {
//       return res.status(400).json({
//         success: false,
//         message: "xml sheet has no data",
//       });
//     }
//   }
//   const connection =
//     connectionProvider.mysqlConnectionStringProvider.getMysqlConnection();
//   const query =
//     "select * from dashboard_info where dashboard_embed_id = ? and id != ?";
//   const load = [reportId, dashboardId];
//   connection.query(query, load, function (err, rows, fields) {
//     if (err) {
//       console.log("ERR1", err);
//       res.status(500).send("Internal Server Error");
//       connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
//         connection
//       );
//     } else {
//       if (rows?.length) {
//         res.status(200).json({ message: "Dashboard already exixts" });
//         connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
//           connection
//         );
//       } else {
//         const queryStatement = `update dashboard_info set dashboard_name = ? , dashboard_embed_id = ?, workspace_id = ? where id = ?`;
//         const payload = [dashboardName, reportId, workspaceId, dashboardId];
//         connection.query(queryStatement, payload, function (err, rows, fields) {
//           if (err) {
//             console.log("ERR2", err);
//             res.status(500).send("Internal Server Error");
//             connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
//               connection
//             );
//           } else {

//             const updateDataset = `update dashboard_and_asset_info set dataset = ?, query_prompt = ?, summary_prompt = ?, graph_prompt = ?, accountId=?, warehouse_name = ?, tables_name = ?, schema_name =? where dashboard_info_id = ?`;
//             const payload = [
//               request.body.database,
//               request.body.queryPrompt,
//               request.body.summaryPrompt,
//               request.body.graphPrompt,
//               request.body.accountId,
//               request.body.warehouse_name,
//               request.body.tables_name,
//               request.body.schema_name,
//               dashboardId,

//             ];
//             connection.query(updateDataset, payload, function (err, rows2, fields) {
//               if (err) {
//                 console.log("ERR1", err);
//                 res.status(500).send("Internal Server Error");
//                 connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
//                   connection
//                 );
//               } else {
//                 if (req.file) {
//                   var insertId = dashboardId;
//                   const insertValues = [];
//                   const removeExistingMapping = `Delete from powerbi_dashboards_user_roles where dashboard_id = ?`;
//                   const removeExistingPayload = [dashboardId];
//                   const selectQuery =
//                     "select * from powerbi_dashboards_user_roles where dashboard_id = ? and user_email = ?";
//                   const insertQuery =
//                     "insert into powerbi_dashboards_user_roles (dashboard_id,user_email,roles) values ?";
//                   connection.query(
//                     removeExistingMapping,
//                     removeExistingPayload,
//                     function (err, rows, fields) {
//                       if (err) {
//                         console.log("ERR3", err);
//                         res.status(500).send("Internal Server Error");
//                         connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
//                           connection
//                         );
//                       } else {
//                         jsonData.forEach((e) => {
//                           // let pass = companyName.slice(0, 2) + e.lastName.slice(0, 2) + "@123";
//                           // const hash = bcrypt.hashSync(pass, 10);
//                           let selectQueryPayload = [insertId, e.Email];
//                           connection.query(
//                             selectQuery,
//                             selectQueryPayload,
//                             function (err, rows, fields) {
//                               if (err) {
//                                 failCount = failCount + 1;
//                                 connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
//                                   connection
//                                 );
//                                 if (failCount + successCount == jsonData.length) {
//                                   res.status(200).json({
//                                     totalRecords: jsonData.length,
//                                     failCount: failCount,
//                                     successCount: successCount,
//                                   });
//                                 }
//                               }
//                               if (rows.length) {
//                                 failCount = failCount + 1;
//                                 if (failCount + successCount == jsonData.length) {
//                                   res.status(200).json({
//                                     totalRecords: jsonData.length,
//                                     failCount: failCount,
//                                     successCount: successCount,
//                                   });
//                                 }
//                               } else {
//                                 insertValues.push([insertId, e.Email, e.Roles]);
//                                 successCount = successCount + 1;
//                                 if (failCount + successCount == jsonData.length) {
//                                   if (connection) {
//                                     connection.query(
//                                       insertQuery,
//                                       [insertValues],
//                                       function (err, rows1, fields) {
//                                         if (err) {
//                                           failCount =
//                                             failCount + insertValues.length;
//                                         } else {
//                                           res.status(200).json({
//                                             totalRecords: jsonData.length,
//                                             failCount: failCount,
//                                             successCount: successCount,
//                                             insertId: insertId,
//                                           });
//                                           connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
//                                             connection
//                                           );
//                                         }
//                                       }
//                                     );
//                                   }
//                                 }
//                               }
//                             }
//                           );
//                         });
//                       }
//                     }
//                   );
//                 } else {
//                   res
//                     .status(200)
//                     .json({ message: "Dashboard Updated Successfully" });
//                   connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
//                     connection
//                   );
//                 }
//               }
//             })

//           }
//         });
//       }
//     }
//   });
//   if (req.file) {
//     await unlinkAsync(path);
//   }
// };

// exports.editPowerbiDashboard = async function (request, res) {
//   const dashboardId = request.params.dashboardId;
//   const powerbiDashboardName = request.body.powerbiDashboardName;
//   const reportId = request.body.reportId;
//   const workspaceId = request.body.workspaceId;
//   const dashboardRole = request.body.dashboardRole;
//   const connection =
//     connectionProvider.mysqlConnectionStringProvider.getMysqlConnection();
//   const query = `select * from dashboard_info where dashboard_embed_id=? and id !=?`;
//   const payload = [reportId, dashboardId];

//   connection.query(query, payload, function (err, rows, fields) {
//     if (err) {
//       res.status(500).send("Internal Server Error");
//       connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
//         connection
//       );
//     } else {
//       if (rows.length) {
//         res.status(200).json({ message: "Dashboard already exists" });
//         connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
//           connection
//         );
//       } else {
//         const query1 =
//           "update dashboard_info set dashboard_name = ? , dashboard_embed_id = ?, workspace_id = ?, single_role = ? where id = ?";
//         const queryPayload1 = [
//           powerbiDashboardName,
//           reportId,
//           workspaceId,
//           dashboardRole,
//           dashboardId,
//         ];
//         connection.query(query1, queryPayload1, function (err, rows1, fields) {
//           if (err) {
//             res.status(500).send("Internal Server Error");
//             connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
//               connection
//             );
//           } else {
//             const updateDataset = `update dashboard_and_asset_info set dataset = ?, query_prompt = ?, summary_prompt = ?, graph_prompt = ?, accountId =? ,warehouse_name = ?, tables_name = ?, schema_name =? where dashboard_info_id = ?`;
//             const payload = [
//               request.body.database,
//               request.body.queryPrompt,
//               request.body.summaryPrompt,
//               request.body.graphPrompt,
//               request.body.accountId,
//               request.body.warehouse_name,
//               request.body.tables_name,
//               request.body.schema_name,
//               dashboardId,

//             ];
//             connection.query(updateDataset, payload, function (err, rows2, fields) {
//               if (err) {
//                 console.log("ERR1", err);
//                 res.status(500).send("Internal Server Error");
//                 connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
//                   connection
//                 );
//               } else {
//                 res.status(200).send("updated");
//                 connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
//                   connection
//                 );
//               }
//             });
//           }
//         });
//       }
//     }
//   });
// };



// exports.saveDashboardDetailsWithAttributes = async function (req, res) {
//   const connection =
//     connectionProvider.mysqlConnectionStringProvider.getMysqlConnection();
//   const query = "select * from dashboard_info where dashboard_embed_id = ?";
//   const load = req.body.dashboardEmbedId;
//   const usersToExclude = req.body.excludeUsers;
//   connection.query(query, load, function (err, rows, fields) {
//     if (err) {
//       res.status(500).send("Internal Server Error");
//       connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
//         connection
//       );
//     }
//     if (rows.length) {
//       res.status(200).json({ message: "Dashboard already exists" });
//       connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
//         connection
//       );
//     } else {
//       const queryStatement =
//         "insert into dashboard_info (dashboard_name,dashboard_embed_id,org_id,admin_id,trusted_attribute,dashboard_platform_flag) values (?,?,?,?,?,?)";
//       const payload = [
//         req.body.dashboardName,
//         req.body.dashboardEmbedId,
//         req.body.userDetails.organisationId,
//         req.body.userDetails.adminId,
//         1,
//         0,
//       ];
//       connection.query(queryStatement, payload, function (err, rows, fields) {
//         if (err) {
//           res.status(500).send("Internal Server Error");
//           connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
//             connection
//           );
//         }
//         var insertId = rows.insertId;
//         const queryStatement1 =
//           "INSERT INTO trusted_attribute_info (dashboard_info_id, filter_info) values (?,?)";
//         const payload1 = [
//           insertId,
//           JSON.stringify([
//             {
//               column: req.body.trustedAttributeColumnName,
//               operator: "IN",
//               values: [req.body.trustedAttributeValue.toLowerCase()],
//             },
//           ]),
//         ];
//         connection.query(
//           queryStatement1,
//           payload1,
//           function (err, rows1, fields) {
//             if (err) {
//               res.status(500).send("Internal Server Error");
//               connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
//                 connection
//               );
//             } else if (usersToExclude.length > 0) {
//               var rowId = rows1.insertId;
//               const payloadToQuery = usersToExclude.map((user) => [
//                 user.value,
//                 rowId,
//                 insertId,
//               ]);
//               // console.log("payloadToQuery", payloadToQuery);
//               const queryStatement2 =
//                 "INSERT INTO trusted_attribute_excluded_users (excluded_user_id, trusted_row_id, dashboard_id) values ?";
//               connection.query(
//                 queryStatement2,
//                 [payloadToQuery],
//                 function (err, rows2, fields) {
//                   if (err) {
//                     res.status(500).send("Internal Server Error");
//                     // console.log("ERROR4321", err);
//                     connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
//                       connection
//                     );
//                   } else {
//                     res.json({ message: "saved", insertId });
//                     connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
//                       connection
//                     );
//                   }
//                 }
//               );
//             } else {
//               res.json({ message: "saved", insertId });
//               connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
//                 connection
//               );
//             }
//           }
//         );
//       });
//     }
//   });
// };

// exports.saveTableauDashboardDetailsWithAttributes = async function (req, res) {
//   const connection =
//     connectionProvider.mysqlConnectionStringProvider.getMysqlConnection();
//   const query = "select * from dashboard_info where dashboard_embed_id = ?";
//   const load = req.body.dashboardEmbedLink;
//   // const usersToExclude = req.body.excludeUsers;
//   connection.query(query, load, function (err, rows, fields) {
//     if (err) {
//       res.status(500).send("Internal Server Error");
//       connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
//         connection
//       );
//     }
//     if (rows.length) {
//       res.status(200).json({ message: "Dashboard already exists" });
//       connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
//         connection
//       );
//     } else {
//       const queryStatement =
//         "insert into dashboard_info (dashboard_name,dashboard_embed_id,org_id,admin_id,trusted_attribute,dashboard_platform_flag) values (?,?,?,?,?,?)";
//       const payload = [
//         req.body.dashboardName,
//         req.body.dashboardEmbedLink,
//         req.body.userDetails.organisationId,
//         req.body.userDetails.adminId,
//         1,
//         2,
//       ];
//       connection.query(queryStatement, payload, function (err, rows, fields) {
//         if (err) {
//           res.status(500).send("Internal Server Error");
//           connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
//             connection
//           );
//         }
//         var insertId = rows.insertId;
//         const queryStatement1 =
//           "INSERT INTO trusted_attribute_info (dashboard_info_id, filter_info) values (?,?)";
//         const payload1 = [
//           insertId,
//           JSON.stringify([
//             {
//               column: req.body.trustedAttributeColumnName,
//               operator: "IN",
//               values: [req.body.trustedAttributeValue.toLowerCase()],
//             },
//           ]),
//         ];
//         connection.query(
//           queryStatement1,
//           payload1,
//           function (err, rows1, fields) {
//             if (err) {
//               res.status(500).send("Internal Server Error");
//               connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
//                 connection
//               );
//             } else {
//               res.json({ message: "saved", insertId });
//               connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
//                 connection
//               );
//             }
//           }
//         );
//       });
//     }
//   });
// };

// exports.editDashboard = async function (request, res) {
//   const dashboardId = request.params.dashboardId;
//   const connection =
//     connectionProvider.mysqlConnectionStringProvider.getMysqlConnection();
//   const query = `select * from dashboard_info where dashboard_embed_id=? and id !=?`;
//   const payload = [request.body.dashboardEmbedId, dashboardId];
//   const excludedUsers = request.body.excludeUsers;
//   // console.log("excludedUsers", excludedUsers);
//   connection.query(query, payload, function (err, rows, fields) {
//     if (err) {
//       res.status(500).send("Internal Server Error");
//       connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
//         connection
//       );
//     } else {
//       if (rows.length) {
//         res.status(200).json({ message: "Dashboard already exists" });
//         connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
//           connection
//         );
//       } else {
//         const query1 =
//           "select * from trusted_attribute_info where dashboard_info_id=?";
//         const queryPayload1 = [dashboardId];
//         connection.query(query1, queryPayload1, function (err, rows1, fields) {
//           if (err) {
//             res.status(500).send("Internal Server Error");
//             connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
//               connection
//             );
//           } else {
//             let query = null;
//             let payload = null;
//             let excludeUserQuery = null;
//             let excludeUserPayload = null;
//             let rows1InsertId = rows1[0]?.id;
//             if (rows1.length && request.body.isTrustedChecked) {
//               // update
//               let filter = JSON.stringify([
//                 {
//                   column: request.body.trustedAttributeColumnName,
//                   operator: "IN",
//                   values: [request.body.trustedAttributeValue.toLowerCase()],
//                 },
//               ]);
//               excludeUserQuery = `delete from trusted_attribute_excluded_users where dashboard_id = ?`;
//               excludeUserPayload = dashboardId;
//               query = `update trusted_attribute_info set filter_info = ? where id = ?`;
//               payload = [filter, rows1[0].id];
//             } else if (!rows1.length && request.body.isTrustedChecked) {
//               // create
//               let filter = JSON.stringify([
//                 {
//                   column: request.body.trustedAttributeColumnName,
//                   operator: "IN",
//                   values: [request.body.trustedAttributeValue.toLowerCase()],
//                 },
//               ]);
//               if (excludedUsers.length > 0) {
//                 excludeUserQuery = `insert into trusted_attribute_excluded_users (trusted_row_id, excluded_user_id, dashboard_id) values ?`;
//                 //  excludeUserPayload = excludedUsers.map((user) => [user.value,rowId,insertId]);
//               }
//               query =
//                 "insert into trusted_attribute_info (dashboard_info_id, filter_info) values (?,?)"; // post api
//               payload = [dashboardId, filter];
//             } else if (rows1.length && !request.body.isTrustedChecked) {
//               // delete
//               excludeUserQuery = `delete from trusted_attribute_excluded_users where dashboard_id = ?`;
//               excludeUserPayload = dashboardId;
//               query = "delete from trusted_attribute_info where id = ?";
//               payload = [rows1[0].id];
//             }
//             if (query) {
//               connection.query(query, payload, function (err, rows, fields) {
//                 //
//                 if (err) {
//                   res.status(500).send("Internal Server Error");
//                   connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
//                     connection
//                   );
//                 } else {
//                   // console.log("exclude   User   Query", excludeUserQuery);
//                   if (excludeUserQuery) {
//                     if (!rows1.length && request.body.isTrustedChecked) {
//                       let rowId = rows?.insertId;
//                       excludeUserPayload = excludedUsers.map((user) => [
//                         rowId,
//                         user.value,
//                         dashboardId,
//                       ]);
//                     }
//                     connection.query(
//                       excludeUserQuery,
//                       [excludeUserPayload],
//                       function (err, rows3, fields) {
//                         if (err) {
//                           res.status(500).send("Internal Server Error");
//                           connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
//                             connection
//                           );
//                         } else {
//                           if (
//                             rows1.length &&
//                             request.body.isTrustedChecked &&
//                             excludedUsers.length > 0
//                           ) {
//                             const bulkInsertQuery =
//                               "insert into trusted_attribute_excluded_users (trusted_row_id, excluded_user_id, dashboard_id) values ?";
//                             const bulkInsertPayload = excludedUsers.map(
//                               (user) => [rows1InsertId, user.value, dashboardId]
//                             );
//                             connection.query(
//                               bulkInsertQuery,
//                               [bulkInsertPayload],
//                               function (err, rows6, fields) {
//                                 if (err) {
//                                   // console.log("ERRORR RRRR", err);
//                                   res.status(500).send("Internal Server Error");
//                                   connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
//                                     connection
//                                   );
//                                 }
//                               }
//                             );
//                           }
//                           const query = `update dashboard_info set dashboard_name = ? , dashboard_embed_id = ?, trusted_attribute = ? where id = ?`;
//                           const payload = [
//                             request.body.dashboardName,
//                             request.body.dashboardEmbedId,
//                             request.body.isTrustedChecked ? 1 : 0,
//                             dashboardId,
//                           ];

//                           connection.query(
//                             query,
//                             payload,
//                             function (err, rows2, fields) {
//                               if (err) {
//                                 res.status(500).send("Internal Server Error");
//                                 connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
//                                   connection
//                                 );
//                               } else {
//                                 const updateDataset = `update dashboard_and_asset_info set dataset = ?, query_prompt = ?, summary_prompt = ?, graph_prompt = ?, accountId = ?, warehouse_name = ?, tables_name = ?, schema_name =? where dashboard_info_id = ?`;
//                                 const payload = [
//                                   request.body.database,
//                                   request.body.queryPrompt,
//                                   request.body.summaryPrompt,
//                                   request.body.graphPrompt,
//                                   request.body.accountId,
//                                   request.body.warehouse,
//                                   request.body.table,
//                                   request.body.schema,

//                                   dashboardId,
//                                 ];
//                                 connection.query(updateDataset, payload, function (err, rows2, fields) {
//                                   if (err) {
//                                     console.log("ERR1", err);
//                                     res.status(500).send("Internal Server Error");
//                                     connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
//                                       connection
//                                     );
//                                   } else {
//                                     res.status(200).send("updated");
//                                   }
//                                 })
//                               }
//                             }
//                           );
//                         }
//                       }
//                     );
//                   } else {
//                     const query = `update dashboard_info set dashboard_name = ? , dashboard_embed_id = ?, trusted_attribute = ? where id = ?`;
//                     const payload = [
//                       request.body.dashboardName,
//                       request.body.dashboardEmbedId,
//                       request.body.isTrustedChecked ? 1 : 0,
//                       dashboardId,
//                     ];

//                     connection.query(
//                       query,
//                       payload,
//                       function (err, rows2, fields) {
//                         if (err) {

//                           res.status(500).send("Internal Server Error");
//                           connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
//                             connection
//                           );
//                         } else {
//                           const updateDataset = `update dashboard_and_asset_info set dataset = ?, query_prompt = ?, summary_prompt = ?, graph_prompt = ?, accountId = ?, warehouse_name = ?, tables_name = ?, schema_name =? where dashboard_info_id = ?`;
//                           const payload = [
//                             request.body.database,
//                             request.body.queryPrompt,
//                             request.body.summaryPrompt,
//                             request.body.graphPrompt,
//                             request.body.accountId,
//                             request.body.warehouse,
//                             request.body.table,
//                             request.body.schema,
//                             dashboardId,
//                           ];
//                           connection.query(updateDataset, payload, function (err, rows2, fields) {
//                             if (err) {
//                               console.log("ERR2", err);
//                               res.status(500).send("Internal Server Error");
//                               connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
//                                 connection
//                               );
//                             } else {
//                               res.status(200).send("updated");
//                             }
//                           })
//                         }
//                       }
//                     );
//                   }
//                 }
//               });
//             } else {
//               const query = `update dashboard_info set dashboard_name = ? , dashboard_embed_id = ?, trusted_attribute = ? where id = ?`;
//               const payload = [
//                 request.body.dashboardName,
//                 request.body.dashboardEmbedId,
//                 request.body.isTrustedChecked ? 1 : 0,
//                 dashboardId,
//               ];

//               connection.query(query, payload, function (err, rows2, fields) {
//                 if (err) {
//                   res.status(500).send("Internal Server Error");
//                   connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
//                     connection
//                   );
//                 } else {
//                   const updateDataset = `update dashboard_and_asset_info set dataset = ?, query_prompt = ?, summary_prompt = ?, graph_prompt = ?, accountId = ?, warehouse_name = ?, tables_name = ?, schema_name =? where dashboard_info_id = ?`;
//                   const payload = [
//                     request.body.database,
//                     request.body.queryPrompt,
//                     request.body.summaryPrompt,
//                     request.body.graphPrompt,
//                     request.body.accountId,
//                     request.body.warehouse,
//                     request.body.table,
//                     request.body.schema,
//                     dashboardId,
//                   ];
//                   connection.query(updateDataset, payload, function (err, rows2, fields) {
//                     if (err) {
//                       console.log("ERR3", err);
//                       res.status(500).send("Internal Server Error");
//                       connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
//                         connection
//                       );
//                     } else {
//                       res.status(200).send("updated");
//                     }
//                   })
//                 }
//               });
//             }
//           }
//         });
//       }
//     }
//   });
// };

// exports.editTableauDashboard = async function (request, res) {
//   const dashboardId = request.params.dashboardId;
//   const connection =
//     connectionProvider.mysqlConnectionStringProvider.getMysqlConnection();
//   const query = `select * from dashboard_info where dashboard_embed_id=? and id !=?`;
//   const payload = [request.body.dashboardEmbedLink, dashboardId];
//   // const excludedUsers = request.body.excludeUsers;
//   // console.log("excludedUsers", excludedUsers);
//   connection.query(query, payload, function (err, rows, fields) {
//     if (err) {
//       res.status(500).send("Internal Server Error");
//       connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
//         connection
//       );
//     } else {
//       if (rows.length) {
//         res.status(200).json({ message: "Dashboard already exists" });
//         connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
//           connection
//         );
//       } else {
//         const query1 =
//           "select * from trusted_attribute_info where dashboard_info_id=?";
//         const queryPayload1 = [dashboardId];
//         connection.query(query1, queryPayload1, function (err, rows1, fields) {
//           if (err) {
//             res.status(500).send("Internal Server Error");
//             connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
//               connection
//             );
//           } else {
//             let query = null;
//             let payload = null;
//             // let excludeUserQuery = null;
//             // let excludeUserPayload = null;
//             let rows1InsertId = rows1[0]?.id;
//             if (rows1.length && request.body.isTrustedChecked) {
//               // update
//               let filter = JSON.stringify([
//                 {
//                   column: request.body.trustedAttributeColumnName,
//                   operator: "IN",
//                   values: [request.body.trustedAttributeValue.toLowerCase()],
//                 },
//               ]);
//               // excludeUserQuery = `delete from trusted_attribute_excluded_users where dashboard_id = ?`;
//               // excludeUserPayload = dashboardId;
//               query = `update trusted_attribute_info set filter_info = ? where id = ?`;
//               payload = [filter, rows1[0].id];
//             } else if (!rows1.length && request.body.isTrustedChecked) {
//               // create
//               let filter = JSON.stringify([
//                 {
//                   column: request.body.trustedAttributeColumnName,
//                   operator: "IN",
//                   values: [request.body.trustedAttributeValue.toLowerCase()],
//                 },
//               ]);
//               // if (excludedUsers.length > 0) {
//               //   excludeUserQuery = `insert into trusted_attribute_excluded_users (trusted_row_id, excluded_user_id, dashboard_id) values ?`;
//               //   //  excludeUserPayload = excludedUsers.map((user) => [user.value,rowId,insertId]);
//               // }
//               query =
//                 "insert into trusted_attribute_info (dashboard_info_id, filter_info) values (?,?)"; // post api
//               payload = [dashboardId, filter];
//             } else if (rows1.length && !request.body.isTrustedChecked) {
//               // delete
//               // excludeUserQuery = `delete from trusted_attribute_excluded_users where dashboard_id = ?`;
//               // excludeUserPayload = dashboardId;
//               query = "delete from trusted_attribute_info where id = ?";
//               payload = [rows1[0].id];
//             }
//             if (query) {
//               connection.query(query, payload, function (err, rows, fields) {
//                 //
//                 if (err) {
//                   res.status(500).send("Internal Server Error");
//                   connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
//                     connection
//                   );
//                 } else {
//                   const query = `update dashboard_info set dashboard_name = ? , dashboard_embed_id = ?, trusted_attribute = ? where id = ?`;
//                   const payload = [
//                     request.body.dashboardName,
//                     request.body.dashboardEmbedLink,
//                     request.body.isTrustedChecked ? 1 : 0,
//                     dashboardId,
//                   ];

//                   connection.query(
//                     query,
//                     payload,
//                     function (err, rows2, fields) {
//                       if (err) {
//                         res.status(500).send("Internal Server Error");
//                         connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
//                           connection
//                         );
//                       } else {
//                         res.status(200).send("updated");
//                       }
//                     }
//                   );
//                 }
//               });
//             } else {
//               const query = `update dashboard_info set dashboard_name = ? , dashboard_embed_id = ?, trusted_attribute = ? where id = ?`;
//               const payload = [
//                 request.body.dashboardName,
//                 request.body.dashboardEmbedLink,
//                 request.body.isTrustedChecked ? 1 : 0,
//                 dashboardId,
//               ];

//               connection.query(query, payload, function (err, rows2, fields) {
//                 if (err) {
//                   res.status(500).send("Internal Server Error");
//                   connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
//                     connection
//                   );
//                 } else {
//                   res.status(200).send("updated");
//                 }
//               });
//             }
//           }
//         });
//       }
//     }
//   });
// };


exports.getUsersAssignedToDashboard = async function (req, res) {
  const dashboardId = req.params.id;
  const orgId = req.body.userDetails.organisationId;
  const connection =
    connectionProvider.mysqlConnectionStringProvider.getMysqlConnection();
  const queryStatement = `select a.first_name, a.last_name, a.work_email, a.id, f.id as filter_id, f.dashboard_id as dashboard_id from admin_info a 
    left join filter_info f 
    on a.id = f.user_id  where a.organisation_id=? and a.role=?`;
  const payload = [orgId, 2];
  connection.query(queryStatement, payload, function (err, rows, fields) {
    if (err) {
      res.status(500).send("Internal Server Error");
      connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
        connection
      );
    } else {
      const userWithSameDashboardId = rows.filter(
        (r) => r.dashboard_id == dashboardId
      );
      const userWithNullDashboardId = rows.filter(
        (r) => r.dashboard_id == null
      );
      const userWithDifferentDashboardId = rows.filter(
        (r) => r.dashboard_id != dashboardId
      );

      const finalArray = [
        ...userWithSameDashboardId,
        ...userWithNullDashboardId,
      ];
      userWithDifferentDashboardId.forEach((user) => {
        if (!finalArray.find((f) => f.id == user.id)) {
          finalArray.push({ ...user, filter_id: null, dashboard_id: null });
        }
      });
      const queryStatement1 = `select gi.*, gf.dashboard_info_id from groups_info gi 
    left join group_filter_info gf 
    on gi.id = gf.groups_info_id  where gi.org_id=?`;
      const payload1 = [orgId];
      connection.query(
        queryStatement1,
        payload1,
        function (err, rows1, fields) {
          if (err) {
            // console.log("ERROR", err);
            res.status(500).send("Internal Server Error");
            connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
              connection
            );
          } else {
            const groupsWithSameDashboardId = rows1.filter(
              (r) => r.dashboard_info_id == dashboardId
            );
            const groupsWithNullDashboardId = rows1.filter(
              (r) => r.dashboard_info_id == null
            );
            const groupsWithDifferentDashboardId = rows1.filter(
              (r) => r.dashboard_info_id != dashboardId
            );

            const finalGroupsArray = [
              ...groupsWithSameDashboardId,
              ...groupsWithNullDashboardId,
            ];
            groupsWithDifferentDashboardId.forEach((group) => {
              if (!finalGroupsArray.find((f) => f.id == group.id)) {
                finalGroupsArray.push({ ...group, dashboard_info_id: null });
              }
            });
            res.json({ userDetails: finalArray, groups: finalGroupsArray });
            connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
              connection
            );
          }
        }
      );
    }
  });
};

exports.shareDashboardToGroup = async function (req, res) {
  const connection =
    connectionProvider.mysqlConnectionStringProvider.getMysqlConnection();
  const queryStatement =
    "insert into group_filter_info (groups_info_id, dashboard_info_id, org_id, filter, created_by) values (?,?,?,?,?)";
  const payload = [
    req.body.groupId,
    req.body.dashboardId,
    req.body.userDetails.organisationId,
    "[]",
    req.body.userDetails.adminId,
  ];
  connection.query(queryStatement, payload, function (err, rows, fields) {
    if (err) {
      res.status(500).send("Internal Server Error");
      connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
        connection
      );
    } else {
      res.status(200).json({ message: "dashboard shared" });
      connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
        connection
      );
    }
  });
};

exports.shareDashboard = async function (req, res) {
  const connection =
    connectionProvider.mysqlConnectionStringProvider.getMysqlConnection();
  const queryStatement = "select * from dashboard_info where id=?";
  const payload = [req.body.dashboardId];
  connection.query(queryStatement, payload, function (err, rows, fields) {
    if (err) {
      res.status(500).send("Internal Server Error");
      connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
        connection
      );
    }
    var trusted_attribute_status = rows[0].trusted_attribute;
    let query =
      "Select * from filter_info where user_id = ? and dashboard_id=?";
    const totalRecords = req.body.users.length;
    let successCount = 0;
    let failureCount = 0;
    req.body.users.forEach((user) => {
      var payload1 = [user.id, req.body.dashboardId];
      connection.query(query, payload1, function (err, rows1, fields) {
        if (err) {
          failureCount++;
          if (successCount + failureCount == totalRecords) {
            res.status(200).send({
              totalRecords: totalRecords,
              success: successCount,
              error: failureCount,
            });
            connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
              connection
            );
          }
        } else {
          if (rows1.length) {
            let updateQuery =
              "update filter_info set trusted_attribute=? where user_id=? and dashboard_id=?";
            let updateQueryPayload = [
              trusted_attribute_status,
              user.id,
              req.body.dashboardId,
            ];
            connection.query(
              updateQuery,
              updateQueryPayload,
              function (err, rows2, fields) {
                if (err) {
                  failureCount++;
                  if (successCount + failureCount == totalRecords) {
                    res.status(200).send({
                      totalRecords: totalRecords,
                      success: successCount,
                      error: failureCount,
                    });
                    connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
                      connection
                    );
                  }
                } else {
                  successCount++;
                  if (successCount + failureCount == totalRecords) {
                    res.status(200).send({
                      totalRecords: totalRecords,
                      success: successCount,
                      error: failureCount,
                    });
                    connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
                      connection
                    );
                  }
                }
              }
            );
          } else {
            let insertQuery =
              "insert into filter_info (org_id, created_by, filter, dashboard_id, user_id, trusted_attribute) values (?,?,?,?,?,?)";
            let insertQueryPayload = [
              req.body.userDetails.organisationId,
              req.body.userDetails.adminId,
              JSON.stringify([]),
              req.body.dashboardId,
              user.id,
              trusted_attribute_status,
            ];
            connection.query(
              insertQuery,
              insertQueryPayload,
              function (err, rows, fields) {
                if (err) {
                  failureCount++;
                  if (successCount + failureCount == totalRecords) {
                    res.status(200).send({
                      totalRecords: totalRecords,
                      success: successCount,
                      error: failureCount,
                    });
                    connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
                      connection
                    );
                  }
                } else {
                  successCount++;
                  if (successCount + failureCount == totalRecords) {
                    res.status(200).send({
                      totalRecords: totalRecords,
                      success: successCount,
                      error: failureCount,
                    });
                    connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
                      connection
                    );
                  }
                }
              }
            );
          }
        }
      });
    });
    // res.status(200).send({ message: "Dashboard shared Successfully!" });
    // connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
    //   connection
    // );
  });
};

exports.unshareDashboardFromGroup = async function (req, res) {
  const connection =
    connectionProvider.mysqlConnectionStringProvider.getMysqlConnection();
  const queryStatement =
    "delete from group_filter_info where dashboard_info_id = ? and groups_info_id = ?";
  const payload = [req.params.dashboardId, req.params.groupId];
  connection.query(queryStatement, payload, function (err, rows, fields) {
    if (err) {
      res.status(500).send("Internal Server Error");
      connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
        connection
      );
      throw err;
    }
    res.status(200).json({ message: "Deleted" });
    connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
      connection
    );
  });
};

exports.unshareDashboard = async function (req, res) {
  const connection =
    connectionProvider.mysqlConnectionStringProvider.getMysqlConnection();
  const queryStatement =
    "delete from filter_info where dashboard_id=? and user_id=?";
  const payload = [req.params.dashboardId, req.params.userId];
  connection.query(queryStatement, payload, function (err, rows, fields) {
    if (err) {
      res.status(500).send("Internal Server Error");
      connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
        connection
      );
      throw err;
    }
    res.status(200).json({ message: "Deleted" });
    connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
      connection
    );
  });
};

// --------------Function to Get crendentials for different Platforms Start

exports.getClientInfoById = async function (req, res) {
  const connection =
    connectionProvider.mysqlConnectionStringProvider.getMysqlConnection();
  const queryStatement =
    "select * from client_info where org_id=? and admin_id=?";
  const payload = [
    req.body.userDetails.organisationId,
    req.body.userDetails.adminId,
  ];
  connection.query(queryStatement, payload, function (err, rows, fields) {
    if (err) {
      res.status(500).send("Internal Server Error");
      connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
        connection
      );
    }
    res.json({ clientDetails: rows[0] });
    connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
      connection
    );
  });
};

exports.getPowerBiClientInfoById = async function (req, res) {
  const connection =
    connectionProvider.mysqlConnectionStringProvider.getMysqlConnection();
  const queryStatement =
    "select * from client_info_powerbi where org_id=? and admin_id=?";
  const payload = [
    req.body.userDetails.organisationId,
    req.body.userDetails.adminId,
  ];
  connection.query(queryStatement, payload, function (err, rows, fields) {
    if (err) {
      res.status(500).send("Internal Server Error");
      connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
        connection
      );
    }
    res.json({ clientDetails: rows[0] });
    connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
      connection
    );
  });
};

exports.getTableauClientInfoById = async function (req, res) {
  const connection =
    connectionProvider.mysqlConnectionStringProvider.getMysqlConnection();
  const queryStatement =
    "select * from client_info_tableau where org_id=? and admin_id=?";
  const payload = [
    req.body.userDetails.organisationId,
    req.body.userDetails.adminId,
  ];
  connection.query(queryStatement, payload, function (err, rows, fields) {
    if (err) {
      res.status(500).send("Internal Server Error");
      connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
        connection
      );
    }
    // if(rows[].length > 1) {
    res.json({ clientDetails: rows[0] });
    connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
      connection
    );
    // } else {
    //   res.json({ Message: "No Info Found" });
    //   connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
    //     connection
    //   );
    // }
  });
};

// --------------Function to Get crendentials for different Platforms End


exports.getDashboardInfoById = async function (req, res) {
  const connection =
    connectionProvider.mysqlConnectionStringProvider.getMysqlConnection();
  const queryStatement = `select d.*, t.filter_info, te.excluded_user_id from dashboard_info d
      left join trusted_attribute_info t on d.id = t.dashboard_info_id 
      left join trusted_attribute_excluded_users te on d.id = te.dashboard_id
      where d.id = ?`;
  const payload = [req.params.id];
  connection.query(queryStatement, payload, function (err, rows, fields) {
    if (err) {
      res.status(500).send("Internal Server Error");
      console.log("ERROR", err);
      connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
        connection
      );
    } else {
      // console.log("ROWSSSSS4", rows);
      const excludedUsers = rows.map((r) => {
        return `'${r.excluded_user_id}'`;
      });
      if (excludedUsers.length > 0 && excludedUsers != "'null'") {
        console.log("excludedUsers", excludedUsers);
        const queryPayload = excludedUsers.join(", ");
        // console.log("excludedUsers", queryPayload);
        const query = `select id, first_name, last_name from admin_info where id in (${excludedUsers})`;
        connection.query(query, queryPayload, function (err, rows1, fields) {
          if (err) {
            res.status(500).send("Internal Server Error");
            connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
              connection
            );
          } else {
            // console.log(rows1);
            const exclude_users = rows1.map((r) => {
              return { value: r.id, label: r.first_name + " " + r.last_name };
            });

            res.json({ dashboard: rows, exclude_users: exclude_users });
            connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
              connection
            );
          }
        });
      } else {
        res.json({ dashboard: rows });
        connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
          connection
        );
      }
    }
  });
};

exports.getTableauDashboardInfoById = async function (req, res) {
  const connection =
    connectionProvider.mysqlConnectionStringProvider.getMysqlConnection();
  const queryStatement = `select d.*, t.filter_info from dashboard_info d 
      left join trusted_attribute_info t on d.id = t.dashboard_info_id 
      where d.id = ?`;
  const payload = [req.params.id];
  connection.query(queryStatement, payload, function (err, rows, fields) {
    if (err) {
      res.status(500).send("Internal Server Error");
      connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
        connection
      );
    } else {
      res.json({ dashboard: rows });
      connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
        connection
      );
    }
  });
};

// exports.getDatasetInfoById = async function (req, res) {
//   const connection = connectionProvider.mysqlConnectionStringProvider.getMysqlConnection();
//   const queryStatement = `select dataset, query_prompt, summary_prompt, graph_prompt, accountId, warehouse_name, schema_name, tables_name from dashboard_and_asset_info where dashboard_info_id = ?`;
//   const payload = [req.params.id];
//   connection.query(queryStatement, payload, function (err, rows, fields) {
//     if (err) {
//       res.status(500).send("Internal Server Error");
//       connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
//         connection
//       );
//     } else {
//       res.json({ dataset: rows });
//       connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
//         connection
//       );
//     }
//   })
// }


// exports.getDatasetInfoById = async (req, res) => {
//   const conn =
//     connectionProvider.mysqlConnectionStringProvider.getMysqlConnection();

//   const sql = `
//     SELECT
//       sta.database_name       AS dataset,             -- ✅ alias + comma fixed
//       dai.query_prompt,
//       dai.summary_prompt,
//       dai.graph_prompt,
//       sc.account_id           AS accountId,
//       sc.username,
//       sta.warehouse_name,
//       sta.schema_name,
//       sta.table_name,
//       sta.platform            AS databasePlatform
//     FROM dashboard_and_asset_info  AS dai
//     LEFT JOIN snowflake_table_asset AS sta
//            ON dai.asset_id = sta.id
//     LEFT JOIN snowflake_config      AS sc
//            ON sta.snowflake_config_id = sc.id
//     WHERE dai.dashboard_info_id = ?;
//   `;

//   try {
//     const [rows] = await conn.promise().query(sql, [req.params.id]);
//     res.json({ dataset: rows });
//   } catch (err) {
//     console.error("getDatasetInfoById:", err);
//     res.status(500).send("Internal Server Error");
//   } finally {
//     connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(conn);
//   }
// };


exports.getDashboardsById = async function (req, res) {
  const connection =
    connectionProvider.mysqlConnectionStringProvider.getMysqlConnection();
  if (req.body.userDetails.role == 1) {
    const queryStatement = `
      with a as (
        select d.id, d.dashboard_name, d.dashboard_embed_id, d.trusted_attribute, d.admin_id, d.workspace_id, d.dashboard_platform_flag, d.single_role, d.created_on,
        gi.category, g.groups_info_id, gu.user_id, count(gu.user_id) as count 
        from dashboard_info d 
        left join group_filter_info g on d.id = g.dashboard_info_id 
        left join groups_info gi on gi.id = g.groups_info_id
        inner join group_user gu on gu.group_id = g.groups_info_id 
        where gi.category = 0 and d.org_id = ?
        group by d.id, d.dashboard_name, d.dashboard_embed_id,
        d.trusted_attribute, gi.category, g.groups_info_id, gu.user_id
        union
        select d.id, d.dashboard_name, d.dashboard_embed_id, d.trusted_attribute, d.admin_id, d.workspace_id, d.dashboard_platform_flag, d.single_role, d.created_on, gi.category,
        g.groups_info_id, a.id as user_id, count(a.id) as count 
          from dashboard_info d 
          left join group_filter_info g on d.id = g.dashboard_info_id 
          left join groups_info gi on  gi.id = g.groups_info_id
          inner join admin_info a on (locate(lower(a.department), lower(gi.dynamic_parameter)) > 0 or 
          locate(lower(a.location), lower(gi.dynamic_parameter)) > 0 or 
          locate(lower(a.job_title), lower(gi.dynamic_parameter)) > 0)
          where gi.category = 1 and d.org_id = ? and a.id != 1 and a.created_by != 0
          group by d.id, d.dashboard_name, d.dashboard_embed_id, d.trusted_attribute, gi.category, g.groups_info_id, user_id
        union
        select d.id, d.dashboard_name, d.dashboard_embed_id, d.trusted_attribute, d.admin_id, d.workspace_id, d.dashboard_platform_flag, d.single_role, d.created_on, 0 as category, 0 as groups_info_id,
        f.user_id as user_id, count(f.user_id) as count
        from dashboard_info d
        left join filter_info f on d.id = f.dashboard_id
        where d.org_id = ? group by d.id, d.dashboard_name, d.dashboard_embed_id, user_id
        ), b as (select id, dashboard_name, dashboard_embed_id, trusted_attribute, admin_id, workspace_id, dashboard_platform_flag, single_role, created_on, user_id from a group by id, dashboard_name, trusted_attribute, user_id)
        select b.id, b.dashboard_name, b.trusted_attribute, b.dashboard_embed_id, b.admin_id, b.workspace_id, b.dashboard_platform_flag, b.single_role, b.created_on, count(b.user_id) as count, 
        ai.first_name, ai.last_name from b left join admin_info ai on b.admin_id = ai.id
        group by id, dashboard_name, dashboard_embed_id;`;
    const payload = [
      req.body.userDetails.organisationId,
      req.body.userDetails.organisationId,
      req.body.userDetails.organisationId,
    ];
    connection.query(queryStatement, payload, function (err, rows, fields) {
      if (err) {
        console.log("ERROR", err);
        res.status(500).send("Internal Server Error");
        connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
          connection
        );
      } else {
        let platformDashboards;
        function checkPlatform() {
          const platformFlag = req.body.userDetails.platformFlag;
          if (platformFlag === 1) {
            platformDashboards = rows.filter(
              (r) => r.dashboard_platform_flag === 0
            );
          } else if (platformFlag === 2) {
            platformDashboards = rows.filter(
              (r) => r.dashboard_platform_flag === 1
            );
          } else if (platformFlag === 3) {
            platformDashboards = rows.filter(
              (r) => r.dashboard_platform_flag === 2
            );
          } else if (platformFlag === 4) {
            platformDashboards = rows.filter(
              (r) =>
                r.dashboard_platform_flag === 0 ||
                r.dashboard_platform_flag === 1
            );
          } else if (platformFlag === 5) {
            platformDashboards = rows.filter(
              (r) =>
                r.dashboard_platform_flag === 0 ||
                r.dashboard_platform_flag === 2
            );
          } else if (platformFlag === 6) {
            platformDashboards = rows.filter(
              (r) =>
                r.dashboard_platform_flag === 1 ||
                r.dashboard_platform_flag === 2
            );
          } else if (platformFlag === 7) {
            platformDashboards = rows;
          }
        }
        checkPlatform();
        // console.log("DASHBOARD", rows);
        res.json({ dashboards: platformDashboards });
        connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
          connection
        );
      }
    });
  } else if (req.body.userDetails.role == 2) {
    const queryStatement = `select f.*, a.first_name, a.last_name, d.dashboard_name, d.dashboard_platform_flag from filter_info f 
          inner join dashboard_info d on f.dashboard_id=d.id 
          inner join admin_info a on f.created_by=a.id 
          where user_id=?`;
    const payload = [req.body.userDetails.adminId];
    connection.query(queryStatement, payload, function (err, rows, fields) {
      if (err) {
        res.status(500).send("Internal Server Error");
        connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
          connection
        );
      } else {
        const query = `select * from groups_info where org_id = ? and category = 1
          UNION
          select gi.* from groups_info gi
          inner join group_user gu on gi.id = gu.group_id where gi.org_id = ? and gu.user_id = ?`;
        const payload1 = [
          req.body.userDetails.organisationId,
          req.body.userDetails.organisationId,
          req.body.userDetails.adminId,
        ];
        connection.query(query, payload1, function (err, groups, fields) {
          if (err) {
            res.status(500).send("Internal Server Error");
            connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
              connection
            );
          } else {
            const dynamicGroups = groups.filter((g) => g.category == 1);
            const filteredGroups = groups.filter((g) => g.category == 0);
            dynamicGroups.forEach((r) => {
              const dynamicObject = JSON.parse(r.dynamic_parameter);
              const filterProperties = Object.keys(dynamicObject);
              filterProperties.every((f) => {
                const values = dynamicObject[f];
                let valueToSearch = null;
                if (f == "Job Title") {
                  valueToSearch = req.body.userDetails.jobTitle;
                } else if (f == "Location") {
                  valueToSearch = req.body.userDetails.location;
                } else if (f == "Department") {
                  valueToSearch = req.body.userDetails.department;
                }
                if (values.find((v) => v == valueToSearch)) {
                  filteredGroups.push(r);
                  return true;
                }
              });
            });
            const groupIds = filteredGroups.map((f) => f.id);
            const dashboardQuery = `select g.*, g.dashboard_info_id as dashboard_id, d.dashboard_name, d.dashboard_platform_flag, a.first_name, a.last_name from group_filter_info g
              left join dashboard_info d on g.dashboard_info_id = d.id 
              left join admin_info a on g.created_by = a.id where g.groups_info_id in (?)`;
            const groupIdPayload = [groupIds.length ? groupIds : null];
            connection.query(
              dashboardQuery,
              groupIdPayload,
              function (err, dashboards, fields) {
                if (err) {
                  res.status(500).send("Internal Server Error");
                  connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
                    connection
                  );
                } else {
                  rows.forEach((r) => {
                    if (
                      !dashboards.find(
                        (d) => d.dashboard_info_id == r.dashboard_id
                      )
                    ) {
                      dashboards.push(r);
                    }
                  });
                  const uniqueDashboards = [];
                  dashboards.forEach((d) => {
                    if (
                      !uniqueDashboards.find(
                        (u) => u.dashboard_id == d.dashboard_id
                      )
                    ) {
                      uniqueDashboards.push(d);
                    }
                  });
                  // dashboards.filter((item,
                  //   index) => dashboards.indexOf(item) === index)
                  // console.log("uniqueDashboards", uniqueDashboards);
                  let platformDashboards;
                  function checkPlatform() {
                    const platformFlag = req.body.userDetails.platformFlag;
                    if (platformFlag === 1) {
                      platformDashboards = uniqueDashboards.filter(
                        (r) => r.dashboard_platform_flag === 0
                      );
                    } else if (platformFlag === 2) {
                      platformDashboards = uniqueDashboards.filter(
                        (r) => r.dashboard_platform_flag === 1
                      );
                    } else if (platformFlag === 3) {
                      platformDashboards = uniqueDashboards.filter(
                        (r) => r.dashboard_platform_flag === 2
                      );
                    } else if (platformFlag === 4) {
                      platformDashboards = uniqueDashboards.filter(
                        (r) =>
                          r.dashboard_platform_flag === 0 ||
                          r.dashboard_platform_flag === 1
                      );
                    } else if (platformFlag === 5) {
                      platformDashboards = uniqueDashboards.filter(
                        (r) =>
                          r.dashboard_platform_flag === 0 ||
                          r.dashboard_platform_flag === 2
                      );
                    } else if (platformFlag === 6) {
                      platformDashboards = uniqueDashboards.filter(
                        (r) =>
                          r.dashboard_platform_flag === 1 ||
                          r.dashboard_platform_flag === 2
                      );
                    } else if (platformFlag === 7) {
                      platformDashboards = uniqueDashboards;
                    }
                  }
                  checkPlatform();
                  res.json({ dashboards: platformDashboards });
                  connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
                    connection
                  );
                }
              }
            );
          }
        });
      }
    });
  }
};

exports.getAllUserGroups = async function (req, res) {
  const connection =
    connectionProvider.mysqlConnectionStringProvider.getMysqlConnection();
  const query = `select * from groups_info where org_id = ? and category = 1
        UNION
        select gi.* from groups_info gi
        inner join group_user gu on gi.id = gu.group_id where gi.org_id = ? and gu.user_id = ?`;
  const payload1 = [
    req.body.userDetails.organisationId,
    req.body.userDetails.organisationId,
    req.body.userDetails.adminId,
  ];
  connection.query(query, payload1, function (err, groups, fields) {
    if (err) {
      res.status(500).send("Internal Server Error");
      connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
        connection
      );
    } else {
      const dynamicGroups = groups.filter((g) => g.category == 1);
      const filteredGroups = groups.filter((g) => g.category == 0);
      dynamicGroups.forEach((r) => {
        const dynamicObject = JSON.parse(r.dynamic_parameter);
        const filterProperties = Object.keys(dynamicObject);
        filterProperties.every((f) => {
          const values = dynamicObject[f];
          let valueToSearch = null;
          if (f == "Job Title") {
            valueToSearch = req.body.userDetails.jobTitle;
          } else if (f == "Location") {
            valueToSearch = req.body.userDetails.location;
          } else if (f == "Department") {
            valueToSearch = req.body.userDetails.department;
          }
          if (values.find((v) => v == valueToSearch)) {
            filteredGroups.push(r);
            return true;
          }
        });
      });
      res.json({ groups: filteredGroups });
      connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
        connection
      );
    }
  });
};

exports.getDashboardsByUserId = async function (req, res) {
  const userId = req.params.userId;
  const connection =
    connectionProvider.mysqlConnectionStringProvider.getMysqlConnection();
  if (req.body.userDetails.role == 1) {
    const checkUserRole = "select a.role from admin_info a where id=?";
    const payload = [userId];
    connection.query(checkUserRole, payload, function (err, rows, fields) {
      if (err) {
        // console.log("ERROR", err);
        res.status(500).send("Internal Server Error");
        connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
          connection
        );
      } else {
        if (rows[0].role == 2) {
          const queryStatement = `select f.*, a.first_name, a.last_name, d.dashboard_name, d.dashboard_platform_flag from filter_info f 
        inner join dashboard_info d on f.dashboard_id=d.id 
        inner join admin_info a on f.created_by=a.id 
        where user_id=?`;
          const payload1 = [userId];
          connection.query(
            queryStatement,
            payload1,
            function (err, rows1, fields) {
              if (err) {
                res.status(500).send("Internal Server Error");
                connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
                  connection
                );
              } else {
                let platformDashboards;
                function checkPlatform() {
                  const platformFlag = req.body.userDetails.platformFlag;
                  if (platformFlag === 1) {
                    platformDashboards = rows1.filter(
                      (r) => r.dashboard_platform_flag === 0
                    );
                  } else if (platformFlag === 2) {
                    platformDashboards = rows1.filter(
                      (r) => r.dashboard_platform_flag === 1
                    );
                  } else if (platformFlag === 3) {
                    platformDashboards = rows1.filter(
                      (r) => r.dashboard_platform_flag === 2
                    );
                  } else if (platformFlag === 4) {
                    platformDashboards = rows1.filter(
                      (r) =>
                        r.dashboard_platform_flag === 0 ||
                        r.dashboard_platform_flag === 1
                    );
                  } else if (platformFlag === 5) {
                    platformDashboards = rows1.filter(
                      (r) =>
                        r.dashboard_platform_flag === 0 ||
                        r.dashboard_platform_flag === 2
                    );
                  } else if (platformFlag === 6) {
                    platformDashboards = rows1.filter(
                      (r) =>
                        r.dashboard_platform_flag === 1 ||
                        r.dashboard_platform_flag === 2
                    );
                  } else if (platformFlag === 7) {
                    platformDashboards = rows1;
                  }
                }
                checkPlatform();
                res.json({ dashboards: platformDashboards });
                connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
                  connection
                );
              }
            }
          );
        } else if (rows[0].role == 1) {
          const queryStatement = `select d.dashboard_name, d.created_on from dashboard_info d where org_id = ?`;
          const payload2 = [req.body.userDetails.organisationId];
          connection.query(
            queryStatement,
            payload2,
            function (err, rows2, fields) {
              if (err) {
                res.status(500).send("Internal Server Error");
                connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
                  connection
                );
              } else {
                let platformDashboards;
                function checkPlatform() {
                  const platformFlag = req.body.userDetails.platformFlag;
                  if (platformFlag === 1) {
                    platformDashboards = rows2.filter(
                      (r) => r.dashboard_platform_flag === 0
                    );
                  } else if (platformFlag === 2) {
                    platformDashboards = rows2.filter(
                      (r) => r.dashboard_platform_flag === 1
                    );
                  } else if (platformFlag === 3) {
                    platformDashboards = rows2.filter(
                      (r) => r.dashboard_platform_flag === 2
                    );
                  } else if (platformFlag === 4) {
                    platformDashboards = rows2.filter(
                      (r) =>
                        r.dashboard_platform_flag === 0 ||
                        r.dashboard_platform_flag === 1
                    );
                  } else if (platformFlag === 5) {
                    platformDashboards = rows2.filter(
                      (r) =>
                        r.dashboard_platform_flag === 0 ||
                        r.dashboard_platform_flag === 2
                    );
                  } else if (platformFlag === 6) {
                    platformDashboards = rows2.filter(
                      (r) =>
                        r.dashboard_platform_flag === 1 ||
                        r.dashboard_platform_flag === 2
                    );
                  } else if (platformFlag === 7) {
                    platformDashboards = rows2;
                  }
                }
                checkPlatform();
                res.json({ dashboards: platformDashboards });
                connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
                  connection
                );
              }
            }
          );
        }
      }
    });
  } else {
    res.status(401).send("unauthorized!");
    connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
      connection
    );
  }
};

exports.getDashboardsByGroupId = async function (req, res) {
  const groupId = req.params.groupId;
  const connection =
    connectionProvider.mysqlConnectionStringProvider.getMysqlConnection();
  if (req.body.userDetails.role == 1) {
    const queryStatement = `select gd.groups_info_id, gd.id as rowId, gd.created_on, gd.filter, d.* from group_filter_info gd inner join dashboard_info d on gd.dashboard_info_id = d.id where gd.groups_info_id = ?`;
    const payload = [groupId];
    connection.query(queryStatement, payload, function (err, rows, fields) {
      if (err) {
        res.status(500).send("Internal Server Error");
        connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
          connection
        );
      } else {
        let platformDashboards;
        function checkPlatform() {
          const platformFlag = req.body.userDetails.platformFlag;
          if (platformFlag === 1) {
            platformDashboards = rows.filter(
              (r) => r.dashboard_platform_flag === 0
            );
          } else if (platformFlag === 2) {
            platformDashboards = rows.filter(
              (r) => r.dashboard_platform_flag === 1
            );
          } else if (platformFlag === 3) {
            platformDashboards = rows.filter(
              (r) => r.dashboard_platform_flag === 2
            );
          } else if (platformFlag === 4) {
            platformDashboards = rows.filter(
              (r) =>
                r.dashboard_platform_flag === 0 ||
                r.dashboard_platform_flag === 1
            );
          } else if (platformFlag === 5) {
            platformDashboards = rows.filter(
              (r) =>
                r.dashboard_platform_flag === 0 ||
                r.dashboard_platform_flag === 2
            );
          } else if (platformFlag === 6) {
            platformDashboards = rows.filter(
              (r) =>
                r.dashboard_platform_flag === 1 ||
                r.dashboard_platform_flag === 2
            );
          } else if (platformFlag === 7) {
            platformDashboards = rows;
          }
        }
        checkPlatform();
        res.json({ dashboards: platformDashboards });
        connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
          connection
        );
      }
    });
  } else {
    res.status(401).send("unauthorized!");
    connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
      connection
    );
  }
};

exports.getAnalyticsDashboardView = async function (req, res, next) {
  const organisationId = req.body.userDetails.organisationId;
  const config = {
    clientId: "70a92f25-b398-4044-b47c-8612b9eddd4a",
    clientSecret:
      "1c101d18b77c132d19a58425b5557e20ce1553980e98240c136e06af5a67c468",
    embedId: "pgB5N",
    filters: [
      { column: "organisation_id", operator: "IN", values: [organisationId] },
    ],
  };
  embed.handleRequest(req, res, next, config);
};

exports.getDasboardView = async function (req, res, next) {
  const userDetails = req.body.userDetails;
  const dashBoardId = req.params.id;
  const connection =
    connectionProvider.mysqlConnectionStringProvider.getMysqlConnection();
  let excludeUserFlag = false;
  // const queryStatement = `select d.dashboard_embed_id,d.dashboard_name,c.admin_client_secret,c.admin_client_id, ti.filter_info from 
  //   dashboard_info d 
  //   inner join client_info c on d.admin_id=c.admin_id 
  //   left join trusted_attribute_info ti on d.id = ti.dashboard_info_id where d.id=?`;
  const queryStatement = `
  SELECT
      d.dashboard_embed_id,
      d.dashboard_name,
      c.admin_client_secret,
      c.admin_client_id,
      ti.filter_info,
      COALESCE(dai.is_ai_enabled,0) AS is_ai_enabled      
  FROM dashboard_info d
  INNER JOIN client_info           c   ON d.admin_id = c.admin_id
  LEFT  JOIN trusted_attribute_info ti  ON d.id       = ti.dashboard_info_id
  LEFT  JOIN dashboard_and_asset_info dai ON dai.dashboard_info_id = d.id  
  WHERE d.id = ?`;
  connection.query(queryStatement, [dashBoardId], function (err, rows, fields) {
    if (err) {
      res.status(500).send("Internal Server Error");
      connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
        connection
      );
    }
    const trustedAttributes = JSON.parse(rows[0]?.filter_info) || [];
    // prepare config
    const config = {
      clientId: rows[0].admin_client_id,
      clientSecret: rows[0].admin_client_secret,
      embedId: rows[0].dashboard_embed_id,
      filters: [],
      isAiEnabled: Boolean(rows[0].is_ai_enabled)
    };
    if (userDetails.role === 2) {
      const excludeTrustedattributeQuery =
        "Select * from trusted_attribute_excluded_users where excluded_user_id = ? and dashboard_id = ?";
      const excludeTrustedattributePayload = [userDetails.adminId, dashBoardId];
      connection.query(
        excludeTrustedattributeQuery,
        excludeTrustedattributePayload,
        function (err, rows5, fields) {
          if (err) {
            res.status(500).send("Internal Server Error");
            connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
              connection
            );
          } else {
            if (rows5.length > 0) {
              excludeUserFlag = true;
            }
            const groupDashboardQuery = `select gf.*, gi.category, gi.dynamic_parameter from group_filter_info gf 
      left join groups_info gi on gf.groups_info_id = gi.id 
      where dashboard_info_id = ?`;
            const payload = [dashBoardId];
            connection.query(
              groupDashboardQuery,
              payload,
              function (err, rows1, fields) {
                if (err) {
                  res.status(500).send("Internal Server Error");
                  connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
                    connection
                  );
                } else {
                  const filterMerge = (mergedFilter, mergingFilter) => {
                    mergingFilter.forEach((f) => {
                      const index = mergedFilter.findIndex(
                        (df) => df.column == f.column
                      );
                      if (index == -1) {
                        mergedFilter.push(f);
                      } else {
                        f.values.forEach((v) => {
                          if (!mergedFilter[index].values.find((f) => f == v)) {
                            mergedFilter[index].values.push(v);
                          }
                        });
                      }
                    });
                    return mergedFilter;
                  };
                  const closedGroupsId = [];
                  let closedGroups = [];
                  const dynamicGroups = [];
                  rows1.forEach((r) => {
                    if (r.category == 0) {
                      closedGroupsId.push(r.groups_info_id);
                      closedGroups.push(r);
                    } else if (r.category == 1) {
                      dynamicGroups.push(r);
                    }
                  });
                  const filteredGroups = [];
                  dynamicGroups.forEach((r) => {
                    const dynamicObject = JSON.parse(r.dynamic_parameter);
                    const filterProperties = Object.keys(dynamicObject);
                    filterProperties.every((f) => {
                      const values = dynamicObject[f];
                      let valueToSearch = null;
                      if (f == "Job Title") {
                        valueToSearch = req.body.userDetails.jobTitle;
                      } else if (f == "Location") {
                        valueToSearch = req.body.userDetails.location;
                      } else if (f == "Department") {
                        valueToSearch = req.body.userDetails.department;
                      }
                      if (values.find((v) => v == valueToSearch)) {
                        filteredGroups.push(r);
                        return true;
                      }
                    });
                  });
                  let userMapQuery = `select * from group_user where user_id = ? and group_id in (?)`;
                  let userMapPayload = [userDetails.adminId, closedGroupsId];
                  if (!closedGroups.length) {
                    userMapQuery = `select * from group_user where user_id = ? and group_id in (null)`;
                    userMapPayload = [userDetails.adminId];
                  }

                  connection.query(
                    userMapQuery,
                    userMapPayload,
                    function (err, rows2, fields) {
                      if (err) {
                        res.status(500).send("Internal Server Error");
                        connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
                          connection
                        );
                      } else {
                        const filterdClosedGroups = closedGroups.filter((c) => {
                          if (
                            rows2.find((r) => {
                              return r.group_id == c.groups_info_id;
                            })
                          ) {
                            return c;
                          }
                        });
                        filterdClosedGroups.forEach((f) => {
                          filteredGroups.push(f);
                        });
                        const dashboardsFilters = [];
                        filteredGroups.forEach((r) => {
                          const parsedFilter = JSON.parse(r.filter);
                          filterMerge(dashboardsFilters, parsedFilter);
                        });
                        const query = `select * from filter_info where dashboard_id = ? and user_id = ?`;
                        const queryParams = [dashBoardId, userDetails.adminId];
                        connection.query(
                          query,
                          queryParams,
                          function (err, rows, fields) {
                            if (err) {
                              res.status(500).send("Internal Server Error");
                              connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
                                connection
                              );
                            }
                            if (trustedAttributes[0]?.values[0] == "email") {
                              trustedAttributes[0].values[0] =
                                userDetails?.workEmail === null ? "" : userDetails?.workEmail;
                            } else if (
                              trustedAttributes[0]?.values[0] == "job_title"
                            ) {
                              trustedAttributes[0].values[0] =
                                userDetails?.jobTitle === null ? "" : userDetails?.jobTitle;
                            } else if (
                              trustedAttributes[0]?.values[0] == "department"
                            ) {
                              trustedAttributes[0].values[0] =
                                userDetails?.department === null ? "" : userDetails?.department;
                            } else if (
                              trustedAttributes[0]?.values[0] == "location"
                            ) {
                              trustedAttributes[0].values[0] =
                                userDetails?.location === null ? "" : userDetails?.location;
                            }
                            if (rows.length) {
                              if (excludeUserFlag) {
                                config.filters = [
                                  ...(JSON.parse(rows[0]?.filter) || []),
                                ];
                              } else {
                                config.filters = [
                                  ...trustedAttributes,
                                  ...(JSON.parse(rows[0]?.filter) || []),
                                ];
                              }
                              filterMerge(config.filters, dashboardsFilters);
                              embed.handleRequest(req, res, next, config);
                              connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
                                connection
                              );
                            } else {
                              //filteredGroups
                              if (filteredGroups.length) {
                                if (!excludeUserFlag) {
                                  config.filters = [...trustedAttributes];
                                }
                                filterMerge(config.filters, dashboardsFilters);
                                embed.handleRequest(req, res, next, config);
                                connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
                                  connection
                                );
                              }
                            }
                          }
                        );
                      }
                    }
                  );
                }
              }
            );
          }
        }
      );
    } else if (userDetails.role === 1) {
      embed.handleRequest(req, res, next, config);
      connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
        connection
      );
    }
    //call embed function
    //res.send(200);
  });
  // embed id
  // client id and secret
};

exports.generateOtp = async function (req, res) {
  const email = req.body.email;
  const organisation = req.body.org.toLowerCase();
  const connection =
    connectionProvider.mysqlConnectionStringProvider.getMysqlConnection();
  const query =
    "select * from admin_info a left join organization_info o on a.organisation_id = o.id where o.company_name = ? and a.work_email = ?";
  const payload = [organisation, email];
  connection.query(query, payload, function (err, rows, fields) {
    if (err) {
      res.status(500).send("Internal Server Error");
      connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
        connection
      );
    } else {
      if (rows.length > 0) {
        const userInfo = rows[0];
        const orgId = rows[0].organisation_id;
        // if (userInfo.password == null) {
        const otp = Math.floor(100000 + Math.random() * 900000);
        const expiryTime = new Date().getTime() + 300000;
        const otpCreationQuery = `INSERT INTO otps (email, org_id, otp, expiry_time) VALUES (?,?,?,?) ON DUPLICATE KEY UPDATE otp = ? , expiry_time = ?`;
        const queryParams = [
          email,
          rows[0].organisation_id,
          otp,
          expiryTime,
          otp,
          expiryTime,
        ];
        connection.query(
          otpCreationQuery,
          queryParams,
          function (err, rows1, fields) {
            if (err) {
              res.status(500).send("Internal Server Error");
              connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
                connection
              );
            } else {
              const subject = "OTP for password reset!";
              const content = `Your OTP to generate password for Embed App is ${otp}. It is Valid for 5 minutes.`;
              // transporter.sendMail(mailOptions, function (error, info) {
              //   if (error) {
              //     console.log(error);
              //   } else {
              //     console.log("Email sent: " + info.response);
              //     mailOptions.to = "";
              //     res.status(200).send("OTP Sent");
              //     connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
              //       connection
              //     );
              //   }
              // });
              const contentQuery = `Select email, password, email_platform from smtp_data where org_id = ?`;
              const contentPayload = [orgId];
              connection.query(
                contentQuery,
                contentPayload,
                function (err, rows1, fields) {
                  if (err) {
                    res.status(500).send("Internal Server Error");
                    connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
                      connection
                    );
                  } else {
                    const emailSender = rows1[0].email;
                    const password = rows1[0].password;
                    const emailPlatform = rows1[0].email_platform;
                    emailPlatform == "Gmail" ?
                      sendEmail(
                        email,
                        subject,
                        content,
                        emailSender,
                        password
                      ) : emailPlatform == "Outlook" ?
                        sendEmailOutlook(
                          email,
                          subject,
                          content,
                          emailSender,
                          password
                        ) : ""
                    // sendEmail(email, subject, content, emailSender, password);
                    res.status(200).send("OTP Sent");
                    connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
                      connection
                    );
                  }
                }
              );
            }
          }
        );
        // } else {
        // res.status(401).send("Password already set");
        // connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
        //   connection
        // );
        // }
      } else {
        res.status(200).send("User not found");
        connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
          connection
        );
      }
    }
  });
};

exports.verifyOtp = async function (req, res) {
  const otp = req.body.otp;
  const email = req.body.email;
  const organisation = req.body.org.toLowerCase();
  const password = req.body.password;
  const connection =
    connectionProvider.mysqlConnectionStringProvider.getMysqlConnection();
  const query = `SELECT o.* FROM otps o left join admin_info a on o.org_id = a.organisation_id and o.email = a.work_email left join organization_info oi on o.org_id = oi.id WHERE o.email = ? AND oi.company_name = ? AND o.otp = ? AND o.expiry_time > '${new Date().getTime()}'`;
  const payload = [email, organisation, otp];
  connection.query(query, payload, (error, results, fields) => {
    if (error) {
      // console.log(error);
      res.status(500).json({ message: "Failed to verify OTP" });
    } else if (results.length === 0) {
      // console.log("Invalid or expired OTP");
      res.status(400).json({ message: "Invalid or expired OTP" });
    } else {
      // console.log("OTP verified");
      const org_id = results[0].org_id;
      const otpId = results[0].id;
      // Update the user's password in the database
      const hash = bcrypt.hashSync(password, 10);
      const updateQuery = `update admin_info set password = ? where work_email = ? and organisation_id = ?`;
      const updatePayload = [hash, email, org_id];
      connection.query(
        updateQuery,
        updatePayload,
        (error, updateresults, fields) => {
          if (error) {
            // console.log(error);
            res.status(500).json({ message: "Failed to reset password" });
          } else {
            // Delete the OTP from the database
            const deleteQuery = `DELETE FROM otps WHERE id = ?`;
            const deletePayload = otpId;
            connection.query(
              deleteQuery,
              deletePayload,
              (deleteError, deleteResults, deleteFields) => {
                if (deleteError) {
                  // console.log(deleteError);
                }
                // console.log("OTP deleted from database");
              }
            );
            res.status(200).json({ message: "Password reset successfully" });
            connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
              connection
            );
          }
        }
      );
    }
  });
};

exports.registerUsers = async function (request, response) {
  const connection =
    connectionProvider.mysqlConnectionStringProvider.getMysqlConnection();
  const selectQuery =
    "select * from admin_info where organisation_id=? and work_email=?";
  const selectQueryPayload = [
    request.body.userDetails.organisationId,
    request.body.workEmail,
  ];
  // const pass =
  //   request.body.userDetails.companyName.slice(0, 2) +
  //   request.body.lastName.slice(0, 2) +
  //   "@123";

  // const hash = bcrypt.hashSync(pass, 10);

  connection.query(
    selectQuery,
    selectQueryPayload,
    function (err, rows, fields) {
      if (err) {
        response.status(500).send("Internal Server Error");
        connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
          connection
        );
      }
      if (rows.length) {
        // response.status(400).send({ message: "User already registered!" });
        response.json({ message: "User already registered!" });
        connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
          connection
        );
      } else {
        const queryStatement =
          "insert into admin_info (first_name,last_name,work_email,organisation_id,job_title,phone,password,status,role,created_by,department,location) values (?,?,?,?,?,?,?,?,?,?,?,?)";
        const payload = [
          request.body.firstName,
          request.body.lastName,
          request.body.workEmail,
          request.body.userDetails.organisationId,
          request.body.jobTitle,
          request.body.phone,
          null,
          1,
          request.body.role.toLowerCase() == "user" ? 2 : 1,
          request.body.userDetails.adminId,
          request.body.department,
          request.body.location,
        ];
        if (connection) {
          connection.query(
            queryStatement,
            payload,
            function (err, rows1, fields) {
              if (err) {
                // console.log("ERROR", err);
                response.status(500).send("Internal Server Error");
                connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
                  connection
                );
              } else {
                const adminNameQuery = `select first_name, last_name from admin_info where id = ?`;
                const idPayload = [request.body.userDetails.adminId];
                connection.query(
                  adminNameQuery,
                  idPayload,
                  function (err, rows2, fields) {
                    if (err) {
                      response.status(500).send("Internal Server Error");
                      connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
                        connection
                      );
                    } else {
                      const adminName =
                        rows2[0].first_name + " " + rows2[0].last_name;
                      const contentQuery = `Select email, password, email_platform from smtp_data where org_id = ?`;
                      const contentPayload = [
                        request.body.userDetails.organisationId,
                      ];
                      connection.query(
                        contentQuery,
                        contentPayload,
                        function (err, rows8, fields) {
                          if (err) {
                            res.status(500).send("Internal Server Error");
                            connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
                              connection
                            );
                          } else {
                            const senderEmail = rows8[0].email;
                            const subject = "Welcome to Embed App!";
                            // const contentText = rows8[0].content;
                            const pass = rows8[0].password;
                            const emailPlatform = rows8[0].email_platform;
                            const email = payload[2];
                            const content = `Dear ${request.body.firstName + " " + request.body.lastName
                              }, <br>
                                               Welcome to Embed App! We're thrilled to have you join us as a new member.<br><br>
                                               Your Admin, ${adminName} has invited you to join the experience. Please visit this <a href="https://embed.diacto.com/reset-password"><b>link</b></a> to set your password and start with your wonderful journey.`;

                            // const subject = "Welcome to Embed App!";
                            // const content = `Dear ${request.body.firstName +
                            //   " " +
                            //   request.body.lastName
                            //   }, <br>  ${contentText}`;
                            // transporter.sendMail(mailOptions, function (error, info) {
                            //   if (error) {
                            //     console.log(error);
                            //   } else {
                            //     console.log("Email sent: " + info.response);
                            //     mailOptions.to = "";
                            //     const insertId = rows1.insertId;
                            //     response.json({ message: "saved", insertId });
                            //     connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
                            //       connection
                            //     );
                            //   }
                            // });
                            console.log("emailPlatform", emailPlatform);
                            emailPlatform == "Gmail" ?
                              sendEmail(
                                email,
                                subject,
                                content,
                                senderEmail,
                                pass
                              ) : emailPlatform == "Outlook" ?
                                sendEmailOutlook(
                                  email,
                                  subject,
                                  content,
                                  senderEmail,
                                  pass
                                ) : ""

                            // sendEmail(
                            //   email,
                            //   subject,
                            //   content,
                            //   senderEmail,
                            //   pass
                            // );
                            const insertId = rows1.insertId;
                            response.json({ message: "saved", insertId });
                            connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
                              connection
                            );
                          }
                        }
                      );
                    }
                  }
                );
              }
            }
          );
        }
      }
    }
  );
};

exports.updateUsers = async function (request, response) {
  const connection =
    connectionProvider.mysqlConnectionStringProvider.getMysqlConnection();
  const selectQuery = `Select first_name from admin_info where work_email = ? and id != ?`;
  const selectPayload = [request.body.workEmail, request.params.userId];
  connection.query(selectQuery, selectPayload, function (err, rows, fields) {
    if (err) {
      response.status(500).send("Internal Server Error");
      connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
        connection
      );
    } else {
      if (rows.length) {
        response.status(409).send({ message: "User with same email already exists" });
        connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
          connection
        );
      } else {
        const query =
          "update admin_info set first_name=? , last_name=? , job_title=? , work_email=? , phone=? , department=? , location=? where id=?";
        const queryPayload = [
          request.body.firstName,
          request.body.lastName,
          request.body.jobTitle,
          request.body.workEmail,
          request.body.phone,
          request.body.department,
          request.body.location,
          request.params.userId,
        ];
        connection.query(query, queryPayload, function (err, rows1, fields) {
          if (err) {
            response.status(500).send("Internal Server Error");
            connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
              connection
            );
          } else {
            response.status(200).send({ message: "User updated successfully!" });
            connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
              connection
            );
          }
        });
      }
    }
  });
};

exports.updateGroup = async function (request, response) {
  const connection =
    connectionProvider.mysqlConnectionStringProvider.getMysqlConnection();
  const searchQuery = "select * from groups_info where name = ? and id != ?";
  const searchQueryPayload = [request.body.groupName, request.params.groupId];
  connection.query(
    searchQuery,
    searchQueryPayload,
    function (err, rows, fields) {
      if (err) {
        response.status(500).send("Internal Server Error");
        connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
          connection
        );
      } else {
        if (rows.length) {
          response
            .status(409)
            .send({ message: "Group with same name already exists!" });
          connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
            connection
          );
        } else {
          let query;
          let queryPayload;
          if (request.body.category == 0) {
            query = "update groups_info set name=? , description=? where id=?";
            queryPayload = [
              request.body.groupName,
              request.body.groupDescription,
              request.params.groupId,
            ];
          } else if (request.body.category == 1) {
            query =
              "update groups_info set name=? , description=?, dynamic_parameter=? where id=?";
            queryPayload = [
              request.body.groupName,
              request.body.groupDescription,
              JSON.stringify(request.body.dynamic_parameter),
              request.params.groupId,
            ];
          }

          connection.query(query, queryPayload, function (err, rows, fields) {
            if (err) {
              response.status(500).send("Internal Server Error");
              connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
                connection
              );
            } else {
              response
                .status(200)
                .send({ message: "Group updated successfully!" });
              connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
                connection
              );
            }
          });
        }
      }
    }
  );
};

exports.getUsersOfDynamicGroup = async function (req, res) {
  const groupId = req.params.groupId;
  const orgId = req.body.userDetails.organisationId;
  const connection =
    connectionProvider.mysqlConnectionStringProvider.getMysqlConnection();
  const query = `select g.dynamic_parameter, g.created_on from groups_info g where id = ?`;
  const payload = [groupId];
  connection.query(query, payload, function (err, rows, fields) {
    if (err) {
      res.status(500).send("Internal Server Error");
      connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
        connection
      );
    } else {
      let dynamicParameter = Object.keys(
        JSON.parse(rows[0].dynamic_parameter)
      )[0].toLowerCase();
      const parameterValues = Object.values(
        JSON.parse(rows[0].dynamic_parameter)
      )[0];
      const groupCreationDate = rows[0].created_on;
      const stringValues = parameterValues.map((str) => `'${str}'`);
      const values = stringValues.join(", ");
      if (dynamicParameter == "job title") {
        dynamicParameter = dynamicParameter.replace(" ", "_");
      }
      const query1 = `select first_name, last_name, created_time from admin_info where ${dynamicParameter} in (${values}) and organisation_id = ? and role = ?`;
      const payload1 = [orgId, 2];
      connection.query(query1, payload1, function (err, rows1, fields) {
        if (err) {
          res.status(500).send("Internal Server Error");
          connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
            connection
          );
        } else {
          res.status(200).json({ users: rows1, groupDate: groupCreationDate });
          connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
            connection
          );
        }
      });
    }
  });
};

exports.getAllUsersByOrgId = async function (req, res) {
  // "select * from admin_info  where organisation_id = ? and id != ? and created_by != ?";
  const connection =
    connectionProvider.mysqlConnectionStringProvider.getMysqlConnection();
  // const query = `select a.first_name, a.last_name, a.role, a.id, b.count from admin_info a left join
  //   (select user_id, count(*) as count from filter_info  where org_id=? group by user_id) b
  //   on a.id = b.user_id
  //   where a.organisation_id = ? and a.id != ? and a.created_by != ?`;
  // const payload = [
  //   req.body.userDetails.organisationId,
  //   req.body.userDetails.organisationId,
  //   req.body.userDetails.adminId,
  //   0,
  // ];
  let dashboard_platform_flag = 0;
  function checkPlatform() {
    const platformFlag = req.body.userDetails.platformFlag;
    if (platformFlag === 1) {
      dashboard_platform_flag = [0];
    } else if (platformFlag === 2) {
      dashboard_platform_flag = [1];
    } else if (platformFlag === 3) {
      dashboard_platform_flag = [2];
    } else if (platformFlag === 4) {
      dashboard_platform_flag = [0, 1];
    } else if (platformFlag === 5) {
      dashboard_platform_flag = [0, 2];
    } else if (platformFlag === 6) {
      dashboard_platform_flag = [1, 2];
    } else if (platformFlag === 7) {
      dashboard_platform_flag = [0, 1, 2];
    }
  }
  checkPlatform();
  const query = `SELECT 
  a.first_name, 
  a.last_name, 
  a.role, 
  a.id,
  a.department,
  a.location, 
  c.count 
FROM 
  admin_info a 
LEFT JOIN 
  (
      SELECT 
          u.id, 
          COUNT(u.dashboard_id) AS count 
      FROM 
          (
              SELECT 
                  a.id, 
                  f.dashboard_id 
              FROM 
                  admin_info a 
              INNER JOIN 
                  filter_info f ON a.id = f.user_id
              WHERE 
                  a.organisation_id = ? 
                  AND a.created_by != 0 
                  AND a.role = 2
          UNION
              SELECT DISTINCT 
                  a.id, 
                  gfi.dashboard_info_id AS dashboard_id  
              FROM 
                  admin_info a 
              INNER JOIN 
                  group_user gu ON gu.user_id = a.id
              LEFT JOIN 
                  groups_info gi ON gi.id = gu.group_id
              INNER JOIN 
                  group_filter_info gfi ON gfi.groups_info_id = gi.id 
              WHERE 
                  a.organisation_id = ? 
                  AND a.created_by != 0 
                  AND gi.category = 0 
                  AND a.role = 2
          UNION  
              SELECT 
                  a.id, 
                  g.dashboard_info_id AS dashboard_id 
              FROM 
                  admin_info a
              INNER JOIN 
                  groups_info gi ON (LOCATE(LOWER(a.department), LOWER(gi.dynamic_parameter)) > 0 OR 
                                    LOCATE(LOWER(a.location), LOWER(gi.dynamic_parameter)) > 0 OR 
                                    LOCATE(LOWER(a.job_title), LOWER(gi.dynamic_parameter)) > 0)
              INNER JOIN 
                  group_filter_info g ON gi.id = g.groups_info_id
              WHERE 
                  gi.category = 1 
                  AND a.organisation_id = ? 
                  AND a.id != 1 
                  AND a.role = 2
          UNION          
              SELECT 
                  a.id, 
                  d.id AS dashboard_id 
              FROM 
                  admin_info a 
              INNER JOIN 
                  dashboard_info d ON a.organisation_id = d.org_id
              WHERE 
                  a.organisation_id = ? 
                  AND a.role = 1 
                  AND a.created_by != 0
          ) u 
      INNER JOIN 
          dashboard_info di ON u.dashboard_id = di.id
      WHERE 
          di.dashboard_platform_flag IN (?) 
      GROUP BY 
          u.id
  ) c ON a.id = c.id
WHERE 
  a.organisation_id = ? 
  AND a.created_by != 0;
`;
  // `select a.first_name, a.last_name, a.role, a.id, c.count from admin_info a
  //                 left join
  //                 (select u.id, count(u.dashboard_id) as count from
  //                   (SELECT a.id, f.dashboard_id FROM admin_info a
  //                     inner join filter_info f on a.id = f.user_id
  //                     where a.organisation_id = ?  and a.created_by != 0 and a.role = 2
  //                   union
  //                   select distinct a.id, gfi.dashboard_info_id as dashboard_id  from admin_info a
  //                     inner join group_user gu on gu.user_id = a.id
  //                     left join groups_info gi on gi.id = gu.group_id
  //                     inner join group_filter_info gfi on gfi.groups_info_id = gi.id
  //                     where a.organisation_id = ? and a.created_by != 0 and gi.category = 0 and a.role = 2
  //                   union
  //                   select a.id, g.dashboard_info_id as dashboard_id from admin_info a
  //                     inner join groups_info gi on (locate(lower(a.department), lower(gi.dynamic_parameter)) > 0 or
  //                       locate(lower(a.location), lower(gi.dynamic_parameter)) > 0 or
  //                       locate(lower(a.job_title), lower(gi.dynamic_parameter)) > 0)
  //                     inner join group_filter_info g on gi.id = g.groups_info_id
  //                     where gi.category = 1 and a.organisation_id = ? and a.id != 1 and a.role = 2
  //                   union
  //                   select a.id, d.id as dashboard_id from admin_info a
  //                     inner join dashboard_info d on a.organisation_id = d.org_id
  //                     where a.organisation_id = ? and a.role = 1 and a.created_by != 0) u group by u.id) c on a.id = c.id
  //                     where a.organisation_id = ? and a.created_by != 0;`;
  const payload = [
    req.body.userDetails.organisationId,
    req.body.userDetails.organisationId,
    req.body.userDetails.organisationId,
    req.body.userDetails.organisationId,
    dashboard_platform_flag,
    req.body.userDetails.organisationId,
  ];
  connection.query(query, payload, function (err, rows, fields) {
    if (err) {
      res.status(500).send("Internal Server Error");
      connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
        connection
      );
    }
    res.status(200).json({ users: rows });
    connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
      connection
    );
  });
};

exports.getAllUsersByGroupId = async function (req, res) {
  const connection =
    connectionProvider.mysqlConnectionStringProvider.getMysqlConnection();
  const query = `select g.user_id, g.created_on, a.first_name, a.last_name, a.work_email from group_user g left join admin_info a on g.user_id = a.id where g.group_id = ?`;
  const payload = [req.params.groupId];
  connection.query(query, payload, function (err, rows, fields) {
    if (err) {
      res.status(500).send("Internal Server Error");
      connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
        connection
      );
    } else {
      res.status(200).json({ users: rows });
      connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
        connection
      );
    }
  });
};

exports.getUserInfoById = async function (req, res) {
  const userId = req.params.userId;
  const connection =
    connectionProvider.mysqlConnectionStringProvider.getMysqlConnection();
  const query =
    "select first_name, last_name, job_title, department, location, phone, work_email, role from admin_info  where id = ?";
  const payload = [userId];
  connection.query(query, payload, function (err, rows, fields) {
    if (err) {
      res.status(500).send("Internal Server Error");
      connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
        connection
      );
    } else {
      res.status(200).json({ user: rows });
      connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
        connection
      );
    }
  });
};

exports.getGroupsAssignedDashboardsByUserId = async function (req, res) {
  const userId = req.params.userId;
  const connection =
    connectionProvider.mysqlConnectionStringProvider.getMysqlConnection();
  const query = `select g.group_id, g.created_on, d.dashboard_name, d.dashboard_platform_flag, d.id as dashboard_id, gi.name from group_user g 
  left join group_filter_info gf on g.group_id = gf.groups_info_id 
  left join dashboard_info d on gf.dashboard_info_id = d.id 
  left join groups_info gi on g.group_id = gi.id where g.user_id = ?  AND (d.dashboard_name IS NOT NULL AND d.id IS NOT NULL)`;
  const payload = [userId];
  connection.query(query, payload, function (err, rows, fields) {
    if (err) {
      // console.log("EROR", err);
      res.status(500).send("Internal Server Error");
      connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
        connection
      );
    } else {
      const staticGroupDashboards = rows;
      // console.log("staticGroupDashboards", staticGroupDashboards);
      const userDetailsQuery = `Select job_title, department, location from admin_info where id = ?`;
      connection.query(userDetailsQuery, payload, function (err, rows, fields) {
        if (err) {
          // console.log("error1", err);
          res.status(500).send("Internal Server Error");
          connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
            connection
          );
        } else {
          const userPropertise = rows[0];
          // console.log("rows", userPropertise);
          const dynamicGroupDashboardsQuery = `Select d.id as dashboard_id, d.dashboard_name, d.dashboard_platform_flag, gi.id as group_id, gi.name, gi.dynamic_parameter, gi.created_on from groups_info gi
             left join group_filter_info gfi on gfi.groups_info_id = gi.id
             left join dashboard_info d on d.id = gfi.dashboard_info_id
            where gi.org_id = ? and gi.category = 1`;
          const orgIdPayload = [req.body.userDetails.organisationId];
          connection.query(
            dynamicGroupDashboardsQuery,
            orgIdPayload,
            function (err, rows, fields) {
              if (err) {
                // console.log("error2", err);
                res.status(500).send("Internal Server Error");
                connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
                  connection
                );
              } else {
                // console.log("ROWS", rows);
                var groupsHaveDashboards = rows.filter((r) => {
                  return r.dashboard_id != null;
                });
                // console.log("groupsHaveDashboards", groupsHaveDashboards);
                const userAssignedOnlyDashoards = groupsHaveDashboards.filter(
                  (obj) => {
                    var dynamicParamObj = JSON.parse(obj.dynamic_parameter);
                    for (var prop in dynamicParamObj) {
                      const formattedProp = prop
                        .toLowerCase()
                        .replace(/ /g, "_");
                      if (userPropertise.hasOwnProperty(formattedProp)) {
                        if (Array.isArray(dynamicParamObj[prop])) {
                          if (
                            !dynamicParamObj[prop].includes(
                              userPropertise[formattedProp]
                            )
                          ) {
                            return false;
                          }
                        } else {
                          if (
                            dynamicParamObj[prop] !==
                            userPropertise[formattedProp]
                          ) {
                            return false;
                          }
                        }
                      }
                    }
                    return true;
                  }
                );
                const mergedArray = userAssignedOnlyDashoards.concat(
                  staticGroupDashboards
                );
                // console.log("FILTERED ARRAY", userAssignedOnlyDashoards);
                var uniqueDashboards = mergedArray.reduce(function (acc, obj) {
                  var existingObj = acc.find(
                    (item) => item.dashboard_id === obj.dashboard_id
                  );
                  if (existingObj) {
                    existingObj.name += ", " + obj.name;
                    existingObj.group_id += ", " + obj.group_id;
                    if (
                      new Date(obj.created_on) <
                      new Date(existingObj.created_on)
                    ) {
                      existingObj.created_on = obj.created_on;
                    }
                  } else {
                    acc.push(obj);
                  }
                  return acc;
                }, []);
                let platformDashboards;
                function checkPlatform() {
                  const platformFlag = req.body.userDetails.platformFlag;
                  if (platformFlag === 1) {
                    platformDashboards = uniqueDashboards.filter(
                      (r) => r.dashboard_platform_flag === 0
                    );
                  } else if (platformFlag === 2) {
                    platformDashboards = uniqueDashboards.filter(
                      (r) => r.dashboard_platform_flag === 1
                    );
                  } else if (platformFlag === 3) {
                    platformDashboards = uniqueDashboards.filter(
                      (r) => r.dashboard_platform_flag === 2
                    );
                  } else if (platformFlag === 4) {
                    platformDashboards = uniqueDashboards.filter(
                      (r) =>
                        r.dashboard_platform_flag === 0 ||
                        r.dashboard_platform_flag === 1
                    );
                  } else if (platformFlag === 5) {
                    platformDashboards = uniqueDashboards.filter(
                      (r) =>
                        r.dashboard_platform_flag === 0 ||
                        r.dashboard_platform_flag === 2
                    );
                  } else if (platformFlag === 6) {
                    platformDashboards = uniqueDashboards.filter(
                      (r) =>
                        r.dashboard_platform_flag === 1 ||
                        r.dashboard_platform_flag === 2
                    );
                  } else if (platformFlag === 7) {
                    platformDashboards = uniqueDashboards;
                  }
                }
                checkPlatform();
                // console.log("DynamicDashboards", uniqueDashboards);
                // console.log("StaticDashboards", staticGroupDashboards);
                // console.log("uniqueDashboards", uniqueDashboards);
                res.status(200).json({ dashboards: platformDashboards });
                connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
                  connection
                );
              }
            }
          );
        }
      });
    }
  });
};

exports.getGroupInfoById = async function (req, res) {
  const groupId = req.params.groupId;
  const connection =
    connectionProvider.mysqlConnectionStringProvider.getMysqlConnection();
  const query = "select * from groups_info  where id = ?";
  const payload = [groupId];
  connection.query(query, payload, function (err, rows, fields) {
    if (err) {
      res.status(500).send("Internal Server Error");
      connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
        connection
      );
    }
    res.status(200).json({ groups: rows });
    connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
      connection
    );
  });
};

exports.getAllDynamicValuesForDynamicGroup = async function (req, res) {
  const orgId = req.body.userDetails.organisationId;
  const connection =
    connectionProvider.mysqlConnectionStringProvider.getMysqlConnection();
  const query = `SELECT DISTINCT department, NULL AS location, NULL AS job_title
FROM admin_info where organisation_id = ?
UNION
SELECT NULL AS department, location, NULL AS job_title
FROM  admin_info where organisation_id = ?
UNION
SELECT NULL AS department, NULL AS location, job_title
FROM admin_info where organisation_id = ?`;

  const payload = [orgId, orgId, orgId];
  connection.query(query, payload, function (err, rows, fields) {
    if (err) {
      res.status(500).send("Internal Server Error");
      connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
        connection
      );
    } else {
      res.status(200).json({ values: rows });
      connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
        connection
      );
    }
  });
};

exports.assignGroupToUsers = async function (req, res) {
  const connection =
    connectionProvider.mysqlConnectionStringProvider.getMysqlConnection();
  const queryStatement =
    "insert into group_user (group_id, user_id, created_by) values ?";
  values = [];
  req.body.users.forEach((u) => {
    values.push([req.params.groupId, u, req.body.userDetails.adminId]);
  });
  const payload = [values];
  connection.query(queryStatement, payload, function (err, rows, fields) {
    if (err) {
      res.status(500).send("Internal Server Error");
      connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
        connection
      );
    } else {
      res.json({ message: "saved" });
      connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
        connection
      );
    }
  });
};

exports.saveGroupFilterDetails = async function (req, res) {
  const connection =
    connectionProvider.mysqlConnectionStringProvider.getMysqlConnection();
  const queryStatement =
    "insert into group_filter_info (groups_info_id, dashboard_info_id, org_id, filter, created_by) values (?,?,?,?,?)";
  const payload = [
    req.body.groupId,
    req.body.dashboardId,
    req.body.userDetails.organisationId,
    JSON.stringify(req.body.filter),
    req.body.userDetails.adminId,
  ];
  connection.query(queryStatement, payload, function (err, rows, fields) {
    if (err) {
      res.status(500).send("Internal Server Error");
      connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
        connection
      );
    }
    res.json({ message: "saved" });
    connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
      connection
    );
  });
};

exports.saveSmtpData = async function (req, res) {
  const connection =
    connectionProvider.mysqlConnectionStringProvider.getMysqlConnection();
  const queryStatement =
    "insert into smtp_data (org_id, email, password, email_platform) values (?,?,?,?)";
  const payload = [
    req.body.userDetails.organisationId,
    req.body.email,
    req.body.password,
    req.body.emailPlatform
  ];
  connection.query(queryStatement, payload, function (err, rows, fields) {
    if (err) {
      console.log("err", err);
      res.status(500).send("Internal Server Error");
      connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
        connection
      );
    } else {
      res.json({ message: "saved" });
      connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
        connection
      );
    }
  });
};
exports.editSmtpData = async function (req, res) {
  const connection =
    connectionProvider.mysqlConnectionStringProvider.getMysqlConnection();
  const queryStatement =
    "update smtp_data set email = ?, password = ?, email_platform = ? where org_id = ?";
  const payload = [
    req.body.email,
    req.body.password,
    req.body.emailPlatform,
    req.body.userDetails.organisationId,
  ];
  connection.query(queryStatement, payload, function (err, rows, fields) {
    if (err) {
      console.log("err", err);
      res.status(500).send("Internal Server Error");
      connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
        connection
      );
    } else {
      res.json({ message: "saved" });
      connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
        connection
      );
    }
  });
};

exports.getSmtpInfoByid = async function (req, res) {
  const connection =
    connectionProvider.mysqlConnectionStringProvider.getMysqlConnection();
  const queryStatement = "Select * from smtp_data where org_id = ?";
  const payload = [req.body.userDetails.organisationId];
  connection.query(queryStatement, payload, function (err, rows, fields) {
    if (err) {
      console.log("err", err);
      res.status(500).send("Internal Server Error");
      connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
        connection
      );
    } else {
      res.json(rows[0]);
      connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
        connection
      );
    }
  });
};

exports.saveFilterDetails = async function (req, res) {
  const connection =
    connectionProvider.mysqlConnectionStringProvider.getMysqlConnection();
  const queryStatement =
    "insert into filter_info (org_id, created_by, filter, dashboard_id, user_id) values (?,?,?,?,?)";
  const payload = [
    req.body.userDetails.organisationId,
    req.body.userDetails.adminId,
    JSON.stringify(req.body.filter),
    req.body.dashboardId,
    req.body.userId,
  ];
  connection.query(queryStatement, payload, function (err, rows, fields) {
    if (err) {
      res.status(500).send("Internal Server Error");
      connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
        connection
      );
    }
    res.json({ message: "saved" });
    connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
      connection
    );
  });
};

exports.updateGroupFilters = async function (req, res) {
  const connection =
    connectionProvider.mysqlConnectionStringProvider.getMysqlConnection();
  const queryStatement = "update group_filter_info set filter = ? where id = ?";
  const payload = [JSON.stringify(req.body.filter), req.params.rowId];
  connection.query(queryStatement, payload, function (err, rows, fields) {
    if (err) {
      res.status(500).send("Internal Server Error");
      connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
        connection
      );
    }
    res.json({ message: "updated" });
    connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
      connection
    );
  });
};

exports.updateFilters = async function (req, res) {
  const connection =
    connectionProvider.mysqlConnectionStringProvider.getMysqlConnection();
  const queryStatement = "update filter_info set filter = ? where id = ?";
  const payload = [JSON.stringify(req.body.filter), req.params.rowId];
  connection.query(queryStatement, payload, function (err, rows, fields) {
    if (err) {
      res.status(500).send("Internal Server Error");
      connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
        connection
      );
    }
    res.json({ message: "updated" });
    connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
      connection
    );
  });
};

exports.deleteUserDashboards = async function (req, res) {
  const connection =
    connectionProvider.mysqlConnectionStringProvider.getMysqlConnection();
  const queryStatement = "delete from filter_info where id = ?";
  const payload = [req.params.rowId];
  connection.query(queryStatement, payload, function (err, rows, fields) {
    if (err) {
      res.status(500).send("Internal Server Error");
      connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
        connection
      );
    }
    res.json({ message: "deleted" });
    connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
      connection
    );
  });
};

exports.deleteGroupDashboard = async function (req, res) {
  const connection =
    connectionProvider.mysqlConnectionStringProvider.getMysqlConnection();
  const queryStatement = "delete from group_filter_info where id = ?";
  const payload = [req.params.rowId];
  connection.query(queryStatement, payload, function (err, rows, fields) {
    if (err) {
      res.status(500).send("Internal Server Error");
      connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
        connection
      );
    }
    res.json({ message: "deleted" });
    connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
      connection
    );
  });
};

exports.deleteUser = async function (req, res) {
  const role = req.params.role;
  const userId = req.params.userId;
  const connection =
    connectionProvider.mysqlConnectionStringProvider.getMysqlConnection();
  const payload = [userId];
  let adminId;
  const query =
    "select id as adminId from admin_info where organisation_id = (select organisation_id from admin_info where id = ?) and created_by = 0";
  connection.query(query, payload, function (err, rows, fields) {
    if (err) {
      res.status(500).send("Internal Server Error");
      connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
        connection
      );
    } else {
      adminId = rows[0].adminId;
      // console.log("adminId", adminId);
      const queryStatement = "delete from filter_info where user_id = ?";
      connection.query(queryStatement, payload, function (err, rows, fields) {
        if (err) {
          res.status(500).send("Internal Server Error");
          connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
            connection
          );
        } else {
          const queryStatement2 = "delete from group_user where user_id = ?";
          connection.query(
            queryStatement2,
            payload,
            function (err, rows, fields) {
              if (err) {
                res.status(500).send("Internal Server Error");
                connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
                  connection
                );
              } else {
                const queryStatement1 = "delete from admin_info where id = ?";
                connection.query(
                  queryStatement1,
                  payload,
                  function (err, rows, fields) {
                    if (err) {
                      res.status(500).send("Internal Server Error");
                      connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
                        connection
                      );
                    } else {
                      if (role == 1) {
                        const queryStatement3 =
                          "delete from client_info where admin_id = ?";
                        connection.query(
                          queryStatement3,
                          payload,
                          function (err, rows, fields) {
                            if (err) {
                              res.status(500).send("Internal Server Error");
                              connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
                                connection
                              );
                            } else {
                              const queryStatement4 =
                                "update filter_info set created_by = ? where created_by = ?";
                              const payload4 = [adminId, userId];
                              connection.query(
                                queryStatement4,
                                payload4,
                                function (err, rows, fields) {
                                  if (err) {
                                    res
                                      .status(500)
                                      .send("Internal Server Error");
                                    connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
                                      connection
                                    );
                                  } else {
                                    const queryStatement5 =
                                      "update dashboard_info set admin_id = ? where admin_id = ?";
                                    connection.query(
                                      queryStatement5,
                                      [adminId, userId],
                                      function (err, rows, fields) {
                                        if (err) {
                                          res
                                            .status(500)
                                            .send("Internal Server Error");
                                          connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
                                            connection
                                          );
                                        } else {
                                          const queryStatement6 =
                                            "update groups_info set created_by = ? where created_by = ?";
                                          connection.query(
                                            queryStatement6,
                                            [adminId, userId],
                                            function (err, rows, fields) {
                                              if (err) {
                                                res
                                                  .status(500)
                                                  .send(
                                                    "Internal Server Error"
                                                  );
                                                connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
                                                  connection
                                                );
                                              } else {
                                                const queryStatement7 =
                                                  "update group_filter_info set created_by = ? where created_by = ?";
                                                connection.query(
                                                  queryStatement7,
                                                  [adminId, userId],
                                                  function (err, rows, fields) {
                                                    if (err) {
                                                      res
                                                        .status(500)
                                                        .send(
                                                          "Internal Server Error"
                                                        );
                                                      connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
                                                        connection
                                                      );
                                                    } else {
                                                      res.json({
                                                        message: "deleted",
                                                      });
                                                      connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
                                                        connection
                                                      );
                                                    }
                                                  }
                                                );
                                              }
                                            }
                                          );
                                        }
                                      }
                                    );
                                  }
                                }
                              );
                            }
                          }
                        );
                      } else {
                        res.json({ message: "deleted" });
                        connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
                          connection
                        );
                      }
                    }
                  }
                );
              }
            }
          );
        }
      });
    }
  });
};

exports.deleteGroup = async function (req, res) {
  const connection =
    connectionProvider.mysqlConnectionStringProvider.getMysqlConnection();
  const queryStatement = "delete from groups_info where id = ?";
  const payload = [req.params.groupId];
  connection.query(queryStatement, payload, function (err, rows, fields) {
    if (err) {
      res.status(500).send("Internal Server Error");
      connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
        connection
      );
    } else {
      const queryStatement1 =
        "delete from group_filter_info where groups_info_id = ?";
      // const payload1 = [req.params.groupId];
      connection.query(queryStatement1, payload, function (err, rows1, fields) {
        if (err) {
          res.status(500).send("Internal Server Error");
          connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
            connection
          );
        } else {
          const queryStatement2 = "delete from group_user where group_id = ?";
          // const payload1 = [req.params.groupId];
          connection.query(
            queryStatement2,
            payload,
            function (err, rows2, fields) {
              if (err) {
                res.status(500).send("Internal Server Error");
                connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
                  connection
                );
              } else {
                res.json({ message: "deleted" });
                connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
                  connection
                );
              }
            }
          );
        }
      });
    }
  });
};

exports.deleteDashboardsInBulk = async function (req, res) {
  const idsToDelete = req.body.idsToDelete.map((id) => id.value);
  const payload = [[idsToDelete]];
  const connection =
    connectionProvider.mysqlConnectionStringProvider.getMysqlConnection();
  const queryStatement = "delete from dashboard_info where id in ?";
  connection.query(queryStatement, payload, function (err, rows, fields) {
    if (err) {
      res.status(500).send("Internal Server Error");
      connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
        connection
      );
    }
    const queryStatement1 = "delete from filter_info where dashboard_id in ?";
    connection.query(queryStatement1, payload, function (err, rows, fields) {
      if (err) {
        res.status(500).send("Internal Server Error");
        connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
          connection
        );
      }
      const queryStatement2 =
        "delete from trusted_attribute_info where dashboard_info_id in ?";
      connection.query(queryStatement2, payload, function (err, rows, fields) {
        if (err) {
          res.status(500).send("Internal Server Error");
          connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
            connection
          );
        }
        const queryStatement3 =
          "delete from group_filter_info where dashboard_info_id in ?";
        connection.query(
          queryStatement3,
          payload,
          function (err, rows, fields) {
            if (err) {
              res.status(500).send("Internal Server Error");
              connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
                connection
              );
            }
            res.json({ message: "deleted" });
            connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
              connection
            );
          }
        );
      });
    });
  });
};

exports.deleteUsersInBulk = async function (req, res) {
  const idsToDelete = req.body.idsToDelete.map((id) => id.value);
  const payload = [[idsToDelete]];
  const connection =
    connectionProvider.mysqlConnectionStringProvider.getMysqlConnection();
  const queryStatement = "delete from filter_info where user_id in ?";
  connection.query(queryStatement, payload, function (err, rows, fields) {
    if (err) {
      res.status(500).send("Internal Server Error");
      connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
        connection
      );
    } else {
      const queryStatement2 = "delete from group_user where user_id in ?";
      connection.query(queryStatement2, payload, function (err, rows, fields) {
        if (err) {
          res.status(500).send("Internal Server Error");
          connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
            connection
          );
        } else {
          const queryStatement1 = "delete from admin_info where id in ?";
          connection.query(
            queryStatement1,
            payload,
            function (err, rows, fields) {
              if (err) {
                res.status(500).send("Internal Server Error");
                connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
                  connection
                );
              } else {
                res.json({ message: "deleted" });
                connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
                  connection
                );
              }
            }
          );
        }
      });
    }
  });
};

exports.deleteGroupsInBulk = async function (req, res) {
  const idsToDelete = req.body.idsToDelete.map((id) => id.value);
  const payload = [[idsToDelete]];
  const connection =
    connectionProvider.mysqlConnectionStringProvider.getMysqlConnection();
  const queryStatement = `delete from groups_info where id in ?`;
  connection.query(queryStatement, payload, function (err, rows, fields) {
    if (err) {
      // console.log("err", err);
      res.status(500).send("Internal Server Error");
      connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
        connection
      );
    } else {
      const queryStatement1 = `delete from group_filter_info where groups_info_id in ?`;
      // const payload1 = [req.params.groupId];
      connection.query(queryStatement1, payload, function (err, rows1, fields) {
        if (err) {
          res.status(500).send("Internal Server Error");
          connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
            connection
          );
        } else {
          const queryStatement2 = `delete from group_user where group_id in ?`;
          // const payload1 = [req.params.groupId];
          connection.query(
            queryStatement2,
            payload,
            function (err, rows2, fields) {
              if (err) {
                res.status(500).send("Internal Server Error");
                connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
                  connection
                );
              } else {
                res.json({ message: "deleted" });
                connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
                  connection
                );
              }
            }
          );
        }
      });
    }
  });
};


exports.uploadUsers = function (req, res) {
  const connection = connectionProvider.mysqlConnectionStringProvider.getMysqlConnection();
  const selectQuery = "SELECT work_email FROM admin_info WHERE organisation_id = ?";
  const insertQuery = `INSERT INTO admin_info (first_name, last_name, work_email, organisation_id, job_title, phone, password, status, role, created_by, department, location) VALUES ?`;
  const contentQuery = "SELECT email, password, email_platform FROM smtp_data WHERE org_id = ?";

  try {
    let path = req.file.path;
    let workbook = XLSX.readFile(path);
    let sheet_name_list = workbook.SheetNames;
    let jsonData = XLSX.utils.sheet_to_json(workbook.Sheets[sheet_name_list[0]]);

    if (jsonData.length <= 1) {
      return res.status(400).json({ success: false, message: "Excel sheet has no data" });
    }

    jsonData.shift(); // Ignore the first row

    const organisationId = req.body.userDetails.organisationId;

    connection.query(selectQuery, [organisationId], function (err, existingUsers) {
      if (err) {
        console.error("Database Error:", err);
        res.status(500).send("Internal Server Error");
        return connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(connection);
      }

      const existingEmails = new Set(existingUsers.map((row) => row.work_email));
      const newUsers = jsonData.filter((user) => !existingEmails.has(user.email));

      if (newUsers.length === 0) {
        unlinkAsync(path);
        res.status(200).json({
          totalRecords: jsonData.length,
          failCount: jsonData.length,
          successCount: 0,
          message: "All records already exist. No new users added."
        });
        return connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(connection);
      }

      const insertValues = newUsers.map((user) => [
        user.firstName,
        user.lastName,
        user.email,
        organisationId,
        user.jobTitle,
        user.contact,
        null,
        1,
        user.role.toLowerCase() === "admin" ? 1 : 2,
        req.body.userDetails.adminId,
        user.department,
        user.location,
      ]);

      connection.query(insertQuery, [insertValues], function (err) {
        if (err) {
          console.error("Insert Error:", err);
          res.status(500).send("Error inserting users.");
          return connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(connection);
        }

        // Fetch SMTP details for email sending
        connection.query(contentQuery, [organisationId], function (err, smtpData) {
          if (err) {
            console.error("SMTP Query Error:", err);
          } else if (smtpData.length > 0) {
            const { email, password, email_platform } = smtpData[0];
            const adminNameQuery = `SELECT first_name, last_name FROM admin_info WHERE id = ?`;

            connection.query(adminNameQuery, [req.body.userDetails.adminId], function (err, adminData) {
              let adminName = "Admin";
              if (!err && adminData.length > 0) {
                adminName = `${adminData[0].first_name} ${adminData[0].last_name}`;
              }

              const subject = "Welcome to Embed App!";
              const content = `Welcome to Embed App! We're thrilled to have you join us as a new member.<br><br>
                              Your Admin, ${adminName} has invited you to join the experience. Please visit this <a href="https://embed.diacto.com/reset-password"><b>link</b></a> to set your password and start with your wonderful journey.`;

              processEmailQueue(insertValues, adminName, subject, content, email, password, email_platform);
            });
          }

          unlinkAsync(path);
          res.status(200).json({
            totalRecords: jsonData.length,
            failCount: jsonData.length - newUsers.length,
            successCount: newUsers.length,
            message: "Bulk upload completed successfully. Emails sent to new users."
          });
          connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(connection);
        });
      });
    });
  } catch (error) {
    console.error("Upload Error:", error);
    res.status(500).json({ success: false, message: "Internal Server Error" });
  }
};


exports.deleteDashboard = async function (req, res) {
  const connection =
    connectionProvider.mysqlConnectionStringProvider.getMysqlConnection();
  const queryStatement = "delete from dashboard_info where id = ?";
  const payload = [req.params.rowId];
  connection.query(queryStatement, payload, function (err, rows, fields) {
    if (err) {
      res.status(500).send("Internal Server Error");
      connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
        connection
      );
    }
    const queryStatement1 = "delete from filter_info where dashboard_id = ?";
    connection.query(queryStatement1, payload, function (err, rows, fields) {
      if (err) {
        res.status(500).send("Internal Server Error");
        connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
          connection
        );
      }
      const queryStatement2 =
        "delete from trusted_attribute_info where dashboard_info_id = ?";
      connection.query(queryStatement2, payload, function (err, rows, fields) {
        if (err) {
          res.status(500).send("Internal Server Error");
          connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
            connection
          );
        }
        const queryStatement3 =
          "delete from group_filter_info where dashboard_info_id = ?";
        connection.query(
          queryStatement3,
          payload,
          function (err, rows, fields) {
            if (err) {
              res.status(500).send("Internal Server Error");
              connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
                connection
              );
            }
            const queryStatement4 =
              "delete from trusted_attribute_excluded_users where dashboard_id = ?";
            connection.query(
              queryStatement4,
              payload,
              function (err, rows, fields) {
                if (err) {
                  res.status(500).send("Internal Server Error");
                  connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
                    connection
                  );
                } else {
                  const queryStatement5 =
                    "delete from powerbi_dashboards_user_roles where dashboard_id = ?";
                  connection.query(
                    queryStatement5,
                    payload,
                    function (err, rows, fields) {
                      if (err) {
                        res.status(500).send("Internal Server Error");
                        connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
                          connection
                        );
                      } else {
                        res.json({ message: "deleted" });
                        connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
                          connection
                        );
                      }
                    }
                  );
                }
              }
            );
          }
        );
      });
    });
  });
};

exports.removeUserFromGroup = async function (req, res) {
  const groupId = req.params.groupId;
  const userId = req.params.userId;
  const connection =
    connectionProvider.mysqlConnectionStringProvider.getMysqlConnection();
  const queryStatement =
    "delete from group_user where group_id = ? and user_id = ?";
  const payload = [groupId, userId];
  connection.query(queryStatement, payload, function (err, rows, fields) {
    if (err) {
      res.status(500).send("Internal Server Error");
      connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
        connection
      );
    } else {
      res.json({ message: "deleted" });
      connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
        connection
      );
    }
  });
};

exports.resetPass = function (request, response) {
  let reqBody = {
    firstName: request.body.firstname,
    lastName: request.body.lastname,
    workEmail: request.body.workemail,
    organizationUrl: request.body.organizationurl,
    jobTitle: request.body.jobtitle,
    phone: request.body.phone,
  };

  response.send("OK");
};

exports.logEvent = function (req, res) {
  const connection =
    connectionProvider.mysqlConnectionStringProvider.getMysqlConnection();
  const queryStatement =
    "insert into dashboard_view_log (event_type, dashboard_id, user_id) values (?,?,?)";
  const payload = [req.body.eventType, req.body.dashboardId, req.body.userId];
  connection.query(queryStatement, payload, function (err, rows, fields) {
    if (err) {
      res.status(500).send("Internal Server Error");
      connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
        connection
      );
      console.log("err", err);
    } else {
      res.json({ message: "saved" });
      connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
        connection
      );
    }
  });
};

exports.logAdminEvent = function (req, res) {
  const connection =
    connectionProvider.mysqlConnectionStringProvider.getMysqlConnection();
  const queryStatement =
    "insert into admin_activity_log (event, user_id, org_id, info) values (?,?,?,?)";
  const payload = [
    req.body.eventType,
    req.body.userDetails.adminId,
    req.body.userDetails.organisationId,
    req.body.info,
  ];
  connection.query(queryStatement, payload, function (err, rows, fields) {
    if (err) {
      res.status(500).send("Internal Server Error");
      connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
        connection
      );
    } else {
      res.json({ message: "saved" });
      connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
        connection
      );
    }
  });
};

exports.saveGroup = function (req, res) {
  const connection =
    connectionProvider.mysqlConnectionStringProvider.getMysqlConnection();
  const searchQuery = "select * from groups_info where name = ? and org_id = ?";
  const searchpayload = [req.body.name, req.body.userDetails.organisationId];
  connection.query(searchQuery, searchpayload, function (err, rows, fields) {
    if (err) {
      res.status(500).send("Internal Server Error");
      connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
        connection
      );
    } else if (rows.length) {
      res.status(200).send("Record already exists");
      connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
        connection
      );
    } else {
      const queryStatement =
        "insert into groups_info (name, description, org_id, category, dynamic_parameter, created_by) values (?,?,?,?,?,?)";
      const payload = [
        req.body.name,
        req.body.description,
        req.body.userDetails.organisationId,
        req.body.type == "ClosedGroup" ? 0 : 1,
        req.body.type == "DynamicGroup"
          ? JSON.stringify(req.body.dynamic_parameter)
          : "",
        req.body.userDetails.adminId,
      ];
      connection.query(queryStatement, payload, function (err, rows, fields) {
        if (err) {
          console.log('err', err)
          res.status(500).send("Internal Server Error");
          connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
            connection
          );
        } else {
          if (req.body.type == "ClosedGroup" && req.body.users.length > 0) {
            const values = [];
            const queryStatement1 = `insert into group_user (group_id, user_id, created_by) values ?`;
            req.body.users.forEach((user) => {
              values.push([
                rows.insertId,
                user.value,
                req.body.userDetails.adminId,
              ]);
            });
            const payload1 = [values];
            connection.query(
              queryStatement1,
              payload1,
              function (err, rows, fields) {
                if (err) {
                  res.status(500).send("Internal Server Error");
                  connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
                    connection
                  );
                } else {
                  res.json({ message: "saved" });
                  connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
                    connection
                  );
                }
              }
            );
          } else {
            res.json({ message: "saved" });
            connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
              connection
            );
          }
        }
      });
    }
  });
};

exports.getAllGroupsByOrgId = async function (req, res) {
  const connection =
    connectionProvider.mysqlConnectionStringProvider.getMysqlConnection();
  const queryStatement =
    "select g.*, a.first_name, a.last_name, COUNT(u.group_id) as count from groups_info g left join admin_info a on g.created_by = a.id  left join group_user u on g.id = u.group_id where g.org_id = ? group by g.name";
  const payload = [req.body.userDetails.organisationId];
  connection.query(queryStatement, payload, function (err, rows, fields) {
    if (err) {
      res.status(500).send("Internal Server Error");
      connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
        connection
      );
    } else {
      if (rows?.length) {
        res.json({ groups: rows });
        connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
          connection
        );
      } else {
        res.json({ groups: [] });
        connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
          connection
        );
      }
    }
  });
};


exports.saveColorTheme = async function (req, res) {
  const orgId = req.body.org_id;
  const colorTheme = req.body.colors;

  const connection = connectionProvider.mysqlConnectionStringProvider.getMysqlConnection();
  const query = `
    INSERT INTO branding_info (org_id, color_theme, created_on, last_updated_on) 
    VALUES (?, ?, NOW(), NOW())
    ON DUPLICATE KEY UPDATE 
    color_theme = ?, 
    last_updated_on = NOW()
  `;

  const payload = [orgId, colorTheme, colorTheme];

  connection.query(query, payload, function (err, result) {
    if (err) {
      res.status(500).send("Internal Server Error");
    } else {
      res.status(200).json({ message: "Color theme saved successfully", result: result });
    }
    connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(connection);
  });
};

exports.getColorTheme = async function (req, res) {
  const orgId = req.params.org_id;

  console.log('test', orgId)
  const connection = connectionProvider.mysqlConnectionStringProvider.getMysqlConnection();
  const query = `SELECT color_theme FROM branding_info WHERE org_id = ?`;

  connection.query(query, [orgId], function (err, result) {
    if (err) {
      res.status(500).send("Internal Server Error");
    } else if (result.length === 0) {
      console.log('result 1', result)
      res.status(404).send("No color theme found for this organization");
    } else {
      console.log('result 2', result)
      res.status(200).json({ colorTheme: result[0].color_theme });
    }
    connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(connection);
  });
};


exports.askQuestionForDOMO = async (req, res) => {
  try {
    /* ───────────────────── 1) Validate input ───────────────────── */
    const { adminId } = req.body.userDetails || {};
    const { question } = req.body;
    if (!adminId) return res.status(400).json({ error: "adminId is required." });

    if (!question || typeof question !== "string" || !question.trim())
      return res.status(400).json({ error: "A valid question is required." });
    console.log("🪵 Step 1: validated input →", { adminId, question });


    /* ───────────────── 3) Lookup datasetId & prompts ───────────── */
    let datasetId, queryPrompt, summaryPrompt, graphPrompt;
    ({ datasetId, queryPrompt, summaryPrompt, graphPrompt } =
      await getDomoDatasetId(dashboardId));
    console.log("🪵 Step 3: dataset & prompts →", { datasetId });

    /* ─────────────────── 4) Fetch dataset schema ───────────────── */
    const schemaResp = await axios.get(
      `https://api.domo.com/v1/datasets/${datasetId}`,
      { headers: { Accept: "application/json", Authorization: `Bearer ${domoToken}` } }
    );
    const cols = schemaResp.data.schema?.columns || [];
    const schemaPreview = cols.map((c) => ({ columnName: c.name, dataType: c.type }));
    console.log("🪵 Step 4: schema preview →", schemaPreview);

    /* ────────────────── 5) Ask OpenAI to generate SQL ──────────── */
    const sqlGenPrompt = `
You are a Domo SQL expert.
Dataset columns (only these exist):
${JSON.stringify(schemaPreview, null, 2)}

The user has asked: "${question}"

Follow these instructions:
${queryPrompt.trim()}

Be sure to:
- Use only the columns listed above.
- Reference the dataset by its ID in backticks in the FROM clause, e.g. FROM \`${datasetId}\`.
- Use MySQL-style date functions (e.g. CURDATE(), DATE_SUB(... INTERVAL ...), YEAR(), MONTH(), QUARTER()); do NOT use DATEADD, DATE_TRUNC, CURRENT_DATE or other unsupported functions.

Return **only** this JSON:
{"sql": "SELECT ..."}
`.trim();

    const queryResp = await openai.chat.completions.create({
      model: "gpt-4o-mini",
      messages: [{ role: "user", content: sqlGenPrompt }],
      temperature: 0.2,
      max_tokens: 4096,
    });

    /* ─────────────── 6) Parse & sanitise the SQL ──────────────── */
    const rawSql = queryResp.choices[0].message.content
      .trim()
      .replace(/^```json\s*|```$/g, "");

    let { sql } = JSON.parse(rawSql);
    sql = sql.trim().replace(/;$/, "");                    // drop trailing ;
    if (!/^SELECT/i.test(sql))
      return res.status(400).json({ error: "Generated SQL must start with SELECT.", sql });
    if (/;/.test(sql))
      return res.status(400).json({ error: "Multiple SQL statements are not allowed.", sql });

    /* substitute placeholder table name, if any */
    sql = sql.replace(/FROM\s+table/gi, `FROM \`${datasetId}\``);

    /* ── NEW: back-tick every dataset column that appears unescaped ───────── */
    function escapeColumns(raw, columnList) {
      columnList.forEach((col) => {
        const safe = col.replace(/[-[\]/{}()*+?.\\^$|]/g, "\\$&");          // regex-escape
        const re = new RegExp(`(?<![\\\`\\.])\\b${safe}\\b`, "gi");       // not after ` or .
        raw = raw.replace(re, "`$&`");
      });
      return raw;
    }
    sql = escapeColumns(sql, cols.map((c) => c.name));
    /* ---------------------------------------------------------------------- */

    /* optional last-N-years filter */
    const yearsMatch = question.match(/last\s+(\d+)\s+years?/i);
    if (yearsMatch && !/Sales_Year\s*(?:>=|>|BETWEEN|IN|=)/i.test(sql)) {
      const n = parseInt(yearsMatch[1], 10);
      const filter = `Sales_Year BETWEEN YEAR(CURDATE()) - ${n} AND YEAR(CURDATE()) - 1`;
      if (/WHERE/i.test(sql)) sql = sql.replace(/WHERE\s+/i, (m) => `${m}${filter} AND `);
      else sql = sql.replace(/(GROUP BY|ORDER BY)/i, `WHERE ${filter} $1`);
    }

    console.log("🪵 Step 6: final SQL →\n", sql);


    /* ─────────────── 7) Execute the SQL on Domo ──────────────── */
    const execResp = await axios.post(
      `https://api.domo.com/v1/datasets/query/execute/${datasetId}`,
      { sql },
      {
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
          Authorization: `Bearer ${domoToken}`,
        },
        validateStatus: (s) => s < 500,
      }
    );
    if (execResp.status >= 400)
      return res.status(400).json({ error: execResp.data.error || execResp.data, sql });

    let domoQueryResult = execResp.data;
    if (Array.isArray(domoQueryResult.columns))
      domoQueryResult.columns = domoQueryResult.columns.map((name) => ({ name }));
    console.log("🪵 Step 7: domo result (trimmed) →", {
      columns: domoQueryResult.columns,
      numRows: domoQueryResult.numRows,
    });

    /* ──────── 7.1 Fetch chart types & build mappings ──────────── */
    let chart_types = [];
    let chart_type_mappings = [];
    try {
      const connection =
        connectionProvider.mysqlConnectionStringProvider.getMysqlConnection();
      const rows = await new Promise((resolve, reject) => {
        connection.query(
          "SELECT chart_name, chart_category, chart_structure FROM chart_types",
          (err, resRows) => {
            if (err) reject(err); else resolve(resRows);
            connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(connection);
          }
        );
      });

      const metadata = domoQueryResult.metadata || [];
      const columns = domoQueryResult.columns || [];
      const colIndex = Object.fromEntries(columns.map((c, i) => [c.name, i]));
      const dims = [], vals = [];
      metadata.forEach((m, i) => (m.aggregated ? vals : dims).push(columns[i]?.name));
      const categoryCol = dims[0] || columns[0]?.name || "category";
      const valueCol = vals[0] || columns[1]?.name || "value";
      const substitute = (v) => (v === "category" ? categoryCol : v === "value" ? valueCol : v);
      const getVals = (field) => domoQueryResult.rows.map((r) => r[colIndex[field]]);

      const resolveStruct = (s) => {
        if (Array.isArray(s)) {
          return s.map((o) => {
            const nf = substitute(o.name), vf = substitute(o.value);
            return { nameField: nf, valueField: vf, nameValues: getVals(nf), valueValues: getVals(vf) };
          });
        }
        const out = Object.fromEntries(Object.entries(s).map(([k, v]) => [k, substitute(v)]));
        if (out.xAxis) out.xValues = getVals(out.xAxis);
        if (out.yAxis) out.yValues = getVals(out.yAxis);
        if (out.visualMap) out.visualMapValues = getVals(out.visualMap);
        /* ── Pie enrichment ─────────────────────────────────────── */
        if (Array.isArray(out.data)) {
          out.data = out.data.map((d) => {
            const nameField = substitute(d.name);
            const valueField = substitute(d.value);
            return {
              nameField,
              valueField,
              nameValues: getVals(nameField),
              valueValues: getVals(valueField),
            };
          });
        }
        return out;
      };

      chart_type_mappings = rows.map((r) => ({
        chart_name: r.chart_name,
        chart_category: r.chart_category.trim(),
        mapping: resolveStruct(typeof r.chart_structure === "string"
          ? JSON.parse(r.chart_structure)
          : r.chart_structure),
      }));
      chart_types = chart_type_mappings.map((c) => c.chart_name);
    } catch { /* ignore DB errors */ }

    console.log("🪵 Step 7.1: chart types in DB →", chart_types);

    /* ─── NEW RULE: 1×1 dataset → disable charts completely ─────── */
    if (domoQueryResult.numRows === 1 && domoQueryResult.numColumns === 1) {
      console.log("🪵 7.1 notice: single row & single column → charts disabled");
      chart_types = [];
      chart_type_mappings = [];
    }

    /* ─────── 7.2  Recommend best charts with OpenAI ─────────── */
    async function getRecommendedCharts(chartTypes, questionTxt, maxRetry = 1) {
      if (chartTypes.length === 0) return [];            // nothing to pick
      const chartList = chartTypes.map((n) => `- ${n}`).join("\n");
      const mkPrompt = () => `
You are a seasoned data-visualisation consultant.

User question:
"${questionTxt}"

Available chart types (choose only from this list):
${chartList}

CHART GUIDELINES: When the data has sales and quantity by date or product or customer, use Bar for Amount and Line for Quantity and keep x axis either date/month/year

Return **exactly three** chart names, JSON only:
{ "recommendations": ["Chart 1", "Chart 2", "Chart 3"] }
`.trim();

      let attempt = 0;
      while (attempt <= maxRetry) {
        const recResp = await openai.chat.completions.create({
          model: "gpt-4o-mini",
          messages: [{ role: "user", content: mkPrompt() }],
          temperature: 0,
          max_tokens: 128,
        });

        try {
          const cleaned = recResp.choices[0].message.content.trim().replace(/^```json\s*|```$/g, "");
          const { recommendations } = JSON.parse(cleaned);

          const norm = (s) => s.toLowerCase().replace(/\s+/g, " ").trim();
          const legal = chartTypes.map(norm);
          const valid = (Array.isArray(recommendations) ? recommendations : [])
            .map(norm)
            .filter((n) => legal.includes(n))
            .map((n) => chartTypes[legal.indexOf(n)]);

          if (valid.length === 3) return valid;
          console.log(`🪵 7.2 warn: got ${valid.length} valid picks →`, valid);
        } catch (e) {
          console.log("🪵 7.2 parse error:", e.message);
        }
        attempt += 1;
      }
      return [];   // no fallback
    }

    const finalChartNames =
      (domoQueryResult.numRows === 1 && domoQueryResult.numColumns === 1)
        ? []                                          // charts disabled
        : await getRecommendedCharts(chart_types, question);

    console.log("🪵 Step 7.2: finalChartNames →", finalChartNames);

    chart_type_mappings = chart_type_mappings
      .filter((m) => finalChartNames.includes(m.chart_name))
      .map((m) => ({ ...m, recommended: true }));
    chart_types = finalChartNames;          // could be []

    /* ─────────────────── 8) Explanation & Insights ─────────────────── */
    let explanation = [];
    let insights = [];
    if (domoQueryResult.numRows > 500) {
      explanation = [
        'Based on provided data, result-set contains more than 500 rows; data is too large to analyse.'
      ];
      insights = [];
    } else {
      const rowsJSON = JSON.stringify(
        { columns: domoQueryResult.columns, rows: domoQueryResult.rows },
        null,
        2
      );

      /* 8.a Explanation prompt */
      const explanationPrompt = `
 You are a DOMO expert analyst.
 
 Query result:
 ${rowsJSON}
 
 Explanation Guideliness
 IMPORTANT: include actual values.
 
FORMAT GUIDELINES:
1. Always start your first line with "Based on provided data, " followed by a descriptive heading. For example: "Based on provided data, top customers this month by total sales:"

2. For basic statistics, use this concise format with first line with "Based on provided data, " and without explanatory sentences:
   Min: [value]
   Max: [value]
   Avg: [value]
   Sum: [value]
   Total: [value]
   Count: [value]
   Median: [value]
   Mode: [value]
   Std Dev: [value]
   Variance: [value]
   Range: [value]
   Q1: [value]
   Q3: [value]
   IQR: [value]


3. For ranked data, after your heading, list each entity from the result with its value on its own line. For example:
   Based on provided data, top {Dimension} by {Metric}:
   {Entity 1}: {Value 1}
   {Entity 2}: {Value 2}
   {Entity 3}: {Value 3}

4. Always include the actual numerical values from the query results.
5. Use bullet points for longer explanations and insights that require context.
6. If the result gives more than 500 records, show a message that the data is too large for AI to process.

 
 Available Chart Types: ${chart_types.join(', ')}
 
 Return ONLY JSON:
 {
   "explanation":"line1\\nline2 ...",
   "chart_types":["A","B","C"]
 }`.trim();



      const expResp = await openai.chat.completions.create({
        model: 'gpt-4o-mini',
        messages: [{ role: 'user', content: explanationPrompt }],
        temperature: 0.3,
        max_tokens: 2048,
      });
      let expRaw = expResp.choices[0].message.content.trim().replace(/^```json\s*|```$/g, '');
      let parsedExp = {};
      try { parsedExp = JSON.parse(expRaw); } catch { }
      const recCharts = parsedExp.chart_types || [];

      explanation = typeof parsedExp.explanation === 'string'
        ? parsedExp.explanation.split('\n')
        : Array.isArray(parsedExp.explanation)
          ? parsedExp.explanation
          : [];

      /* override chart picks if 3 valid names arrived */
      const norm = s => s.toLowerCase().replace(/\s+/g, ' ').trim();
      const legal = chart_types.map(norm);
      const picked = recCharts
        .map(norm)
        .filter(n => legal.includes(n))
        .map(n => chart_types[legal.indexOf(n)]);
      if (picked.length === 3) {
        chart_types = picked;
        chart_type_mappings = chart_type_mappings
          .filter(m => chart_types.includes(m.chart_name))
          .map(m => ({ ...m, recommended: true }));
      }

      /* 8.b Insights prompt */
      const insightsPrompt = `
 You are a DOMO expert analyst.
 
 Same query result:
 ${rowsJSON}
 
 Provide actionable insights with numbers.
 Return ONLY JSON:
 { "insights":"• a\\n• b" }
 `.trim();

      const insResp = await openai.chat.completions.create({
        model: 'gpt-4o-mini',
        messages: [{ role: 'user', content: insightsPrompt }],
        temperature: 0.4,
        max_tokens: 1024,
      });
      let insRaw = insResp.choices[0].message.content.trim().replace(/^```json\s*|```$/g, '');
      let parsedIns = {};
      try { parsedIns = JSON.parse(insRaw); } catch { }
      insights = typeof parsedIns.insights === 'string'
        ? parsedIns.insights.split('\n')
        : Array.isArray(parsedIns.insights)
          ? parsedIns.insights
          : [];
    }

    /* ─────────────────── 9) Clean lists ─────────────────── */
    const clean = a => a.map(l => l.replace(/^\s*(?:[-•]|\d+\.)\s*/, ''));
    explanation = clean(explanation);
    insights = clean(insights).slice(0, 10);

    /* ─────────────────── 10) Respond ─────────────────── */
    console.log('🪵 Step 10: sending payload');
    return res.json({
      domoResult: domoQueryResult,
      explanation,
      insights,
      chart_types,
      chart_type_mappings,
      query: sql,
    });

  } catch (err) {
    console.error('askQuestionForDOMO error:', err);
    return res.status(500).json({ error: err.message || 'Internal Server Error' });
  }
};




async function getDomoDatasetId(dashboardId) {
  const connection = connectionProvider.mysqlConnectionStringProvider.getMysqlConnection();
  try {
    const [rows] = await connection.promise().query(`
        SELECT dataset, query_prompt, summary_prompt, graph_prompt,
               warehouse_name, schema_name, tables_name
        FROM dashboard_and_asset_info
        WHERE dashboard_info_id = ?`,
      [dashboardId]
    );

    if (!rows.length) throw new Error(`No dataset for dashboardId=${dashboardId}`);

    return rows[0];
  } finally {
    connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(connection);
  }
}


exports.saveQuery = async function (req, res) {
  const connection =
    connectionProvider.mysqlConnectionStringProvider.getMysqlConnection();

  const { dashboardId, question, query } = req.body;
  const userId = req.body.userDetails?.adminId;

  /* ── 1. Reject obvious bad calls ───────────────────────────── */
  if (!userId || !dashboardId || !query?.trim()) {
    res.status(400).send("Missing required fields");
    return connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
      connection
    );
  }

  /* ── 2. First look for an exact duplicate ──────────────────── */
  const dupSql = `
        SELECT id,
               question AS title,
               query,
               created_at AS timestamp
          FROM saved_queries
         WHERE user_id      = ?
           AND dashboard_id = ?
           AND query        = ?
         LIMIT 1
  `;

  connection.query(dupSql, [userId, dashboardId, query], function (dupErr, dupRows) {
    if (dupErr) {
      res.status(500).send("Internal Server Error");
      return connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
        connection
      );
    }

    /* 2-a) Already saved → just return existing row */
    if (dupRows.length) {
      res.json({ historyItem: dupRows[0], duplicate: true });
      return connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
        connection
      );
    }

    /* ── 3. Insert brand-new record ──────────────────────────── */
    const insertSql = `
        INSERT INTO saved_queries
          (dashboard_id, user_id, question, query)
        VALUES (?,?,?,?)
    `;
    const payload = [dashboardId, userId, question, query];

    connection.query(insertSql, payload, function (insErr, insResult) {
      if (insErr) {
        res.status(500).send("Internal Server Error");
        return connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
          connection
        );
      }

      /* ── 4. Fetch & return the row we just inserted ────────── */
      const selSql = `
            SELECT id,
                   question AS title,
                   query,
                   created_at AS timestamp
              FROM saved_queries
             WHERE id = ?
             LIMIT 1
      `;
      connection.query(selSql, [insResult.insertId], function (selErr, selRows) {
        if (selErr) {
          res.status(500).send("Internal Server Error");
        } else {
          res.json({ historyItem: selRows[0], duplicate: false });
        }
        connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
          connection
        );
      });
    });
  });
};


/* ─────────────────────────────── getChatHistory ────────────────────────────── */
exports.getChatHistory = async function (req, res) {
  const connection =
    connectionProvider.mysqlConnectionStringProvider.getMysqlConnection();

  const userId = req.query.userId;
  if (!userId) {
    res.status(400).send("Missing userId");
    return;
  }

  /*   Select the most recent 30 days of chats (adjust table / columns as needed) */
  const selectSql = `
      SELECT id,
             question      AS title,
             query,
             created_at    AS timestamp
        FROM saved_queries
       WHERE user_id = ?
         AND created_at >= DATE_SUB(NOW(), INTERVAL 30 DAY)
       ORDER BY created_at DESC
  `;

  connection.query(selectSql, [userId], function (err, rows) {
    if (err) {
      res.status(500).send("Internal Server Error");
    } else {
      res.json({ history: rows });
    }
    connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
      connection
    );
  });
};

/* ───────────────────────── deleteChatHistory ───────────────────────── */
exports.deleteChatHistory = async function (req, res) {
  const connection =
    connectionProvider.mysqlConnectionStringProvider.getMysqlConnection();

  const historyId = req.params.id;
  const userId = (req.body && req.body.userId) || null;

  if (!historyId || !userId) {
    res.status(400).send("Missing parameters");
    return;
  }

  const delSql = `
      DELETE FROM saved_queries
       WHERE id = ? AND user_id = ?
  `;

  connection.query(delSql, [historyId, userId], function (err, result) {
    if (err) {
      res.status(500).send("Internal Server Error");
    } else if (result.affectedRows === 0) {
      res.status(404).send("Record not found");
    } else {
      res.json({ message: "Chat deleted" });
    }
    connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
      connection
    );
  });
};


///////////////////////////////////////////////////////////////////////////////////////////////
//// --------- Functions to fetch Table Assets for the logged in user -----------//////
///////////////////////////////////////////////////////////////////////////////////////////////

exports.getUserAssets = function (req, res) {
  const connection = connectionProvider.mysqlConnectionStringProvider.getMysqlConnection();

  // Get userId from the decoded token attached by cookieDecoder middleware
  const adminId = req.body.userDetails.adminId;
  console.log('userdetails', req.body.userDetails);
  if (!adminId) {
    return res.status(401).json({ message: "Unauthorized: User ID not found." });
  }

  Promise.all([
    getSnowflakeAssets(connection, adminId),
    getMysqlAssets(connection, adminId),
    getExcelAssets(connection, adminId),
  ])
    .then(([snowflakeAssets, mysqlAssets, excelAssets]) => {
      // Combine the results into a single response object
      const response = {
        snowflakeAssets,
        mysqlAssets,
        excelAssets
      };

      res.status(200).json(response);
    })
    .catch((err) => {
      console.error("Database query error:", err);
      res.status(500).json({ error: "Internal Server Error" });
    })
    .finally(() => {
      // Ensure the database connection is closed
      connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(connection);
    });
};


// const getSnowflakeAssets = (connection, userId) => {
//   return new Promise((resolve, reject) => {
//     /* ─── A.  Singles (same query as before, but exclude combined rows) ─── */
//     const singlesSql = `
//       SELECT 
//         st.id, st.admin_id, st.org_id, st.asset_uuid, st.snowflake_config_id, 
//         st.platform, st.warehouse_name, st.database_name, st.schema_name, 
//         st.table_name, st.created_at,
//         sc.account_id, sc.username,
//         NULL  AS combined_asset_id          
//       FROM snowflake_table_asset  st
//       JOIN snowflake_config       sc ON st.snowflake_config_id = sc.id
//       WHERE st.admin_id = ? AND st.combined_asset_id IS NULL
//     `;

//     /* ─── B.  Combined datasets (one row per combined_table_asset) ─── */
//     const combinedSql = `
//       SELECT
//         cta.id                                  AS id,                 
//         ANY_VALUE(st.admin_id)                  AS admin_id,
//         ANY_VALUE(st.org_id)                    AS org_id,
//         NULL                                    AS asset_uuid,
//         ANY_VALUE(st.snowflake_config_id)       AS snowflake_config_id,
//         cta.platform,
//         ANY_VALUE(st.warehouse_name)            AS warehouse_name,
//         ANY_VALUE(st.database_name)             AS database_name,
//         ANY_VALUE(st.schema_name)               AS schema_name,
//         cta.name                                AS table_name,         
//         MIN(st.created_at)                      AS created_at,
//         ANY_VALUE(sc.account_id)                AS account_id,
//         ANY_VALUE(sc.username)                  AS username,
//         cta.id                                  AS combined_asset_id
//       FROM combined_table_asset        cta
//       JOIN snowflake_table_asset       st  ON st.combined_asset_id = cta.id
//       JOIN snowflake_config            sc  ON st.snowflake_config_id = sc.id
//       WHERE st.admin_id = ?
//       GROUP BY cta.id, cta.name, cta.platform
//     `;

//     /* run both queries then concat the rows */
//     connection.query(singlesSql, [userId], (err1, singleRows) => {
//       if (err1) return reject(err1);

//       connection.query(combinedSql, [userId], (err2, comboRows) => {
//         if (err2) return reject(err2);

//         /* merge & resolve */
//         resolve([...singleRows, ...comboRows]);
//       });
//     });
//   });
// };

// const getMysqlAssets = (connection, userId) => {
//   return new Promise((resolve, reject) => {
//     /* ─── A.  Singles ─── */
//     const singlesSql = `
//       SELECT 
//         mt.id, mt.admin_id, mt.org_id, mt.asset_uuid, mt.mysql_config_id,
//         mt.platform, mt.database_name, mt.table_name, mt.created_at,
//         mc.username, mc.host,
//         NULL AS combined_asset_id
//       FROM mysql_table_asset  mt
//       JOIN mysql_config       mc ON mt.mysql_config_id = mc.id
//       WHERE mt.admin_id = ? AND mt.combined_asset_id IS NULL
//     `;

//     /* ─── B.  Combined datasets ─── */
//     const combinedSql = `
//       SELECT
//         cta.id                             AS id,
//         ANY_VALUE(mt.admin_id)             AS admin_id,
//         ANY_VALUE(mt.org_id)               AS org_id,
//         NULL                               AS asset_uuid,
//         ANY_VALUE(mt.mysql_config_id)      AS mysql_config_id,
//         cta.platform,
//         ANY_VALUE(mt.database_name)        AS database_name,
//         cta.name                           AS table_name,      
//         MIN(mt.created_at)                 AS created_at,
//         ANY_VALUE(mc.username)             AS username,
//         ANY_VALUE(mc.host)                 AS host,
//         cta.id                             AS combined_asset_id
//       FROM combined_table_asset  cta
//       JOIN mysql_table_asset     mt  ON mt.combined_asset_id = cta.id
//       JOIN mysql_config          mc  ON mt.mysql_config_id   = mc.id
//       WHERE mt.admin_id = ?
//       GROUP BY cta.id, cta.name, cta.platform
//     `;

//     connection.query(singlesSql, [userId], (err1, singles) => {
//       if (err1) return reject(err1);

//       connection.query(combinedSql, [userId], (err2, combos) => {
//         if (err2) return reject(err2);

//         resolve([...singles, ...combos]);
//       });
//     });
//   });
// };

/* ─────────────────────────────────────────────── */
/*  1.  Snowflake                                 */
/* ─────────────────────────────────────────────── */
const getSnowflakeAssets = (connection, userId) => {
  return new Promise((resolve, reject) => {

    /* A. stand-alone Snowflake tables */
    const singlesSql = `
      SELECT
        st.id, st.admin_id, st.org_id, st.asset_uuid, st.snowflake_config_id,
        st.platform, st.warehouse_name, st.database_name, st.schema_name,
        st.table_name, st.created_at,
        sc.account_id, sc.username,
        NULL AS combined_asset_id,
        NULL AS member_db_ids                       -- keep shape consistent
      FROM snowflake_table_asset  st
      JOIN snowflake_config       sc ON st.snowflake_config_id = sc.id
      WHERE st.admin_id = ? AND st.combined_asset_id IS NULL
    `;

    /* B. combined datasets */
    const combinedSql = `
      SELECT
        cta.id                                   AS id,                 -- numeric PK of the combo
        ANY_VALUE(st.admin_id)                   AS admin_id,
        ANY_VALUE(st.org_id)                     AS org_id,

        /* ---> list of ALL child asset_uuids <--- */
        JSON_ARRAYAGG(st.asset_uuid)             AS asset_uuid,

        JSON_ARRAYAGG(st.id)                     AS member_db_ids,      -- numeric PKs of children
        ANY_VALUE(st.snowflake_config_id)        AS snowflake_config_id,
        cta.platform,
        ANY_VALUE(st.warehouse_name)             AS warehouse_name,
        ANY_VALUE(st.database_name)              AS database_name,
        ANY_VALUE(st.schema_name)                AS schema_name,
        cta.name                                 AS table_name,
        MIN(st.created_at)                       AS created_at,
        ANY_VALUE(sc.account_id)                 AS account_id,
        ANY_VALUE(sc.username)                   AS username,
        cta.id                                   AS combined_asset_id
      FROM combined_table_asset        cta
      JOIN snowflake_table_asset       st  ON st.combined_asset_id = cta.id
      JOIN snowflake_config            sc  ON st.snowflake_config_id = sc.id
      WHERE st.admin_id = ?
      GROUP BY cta.id, cta.name, cta.platform
    `;

    /* Run both queries and merge */
    connection.query(singlesSql, [userId], (err1, singles) => {
      if (err1) return reject(err1);

      connection.query(combinedSql, [userId], (err2, combos) => {
        if (err2) return reject(err2);
        resolve([...singles, ...combos]);
      });
    });
  });
};


/* ─────────────────────────────────────────────── */
/*  2.  MySQL                                     */
/* ─────────────────────────────────────────────── */
const getMysqlAssets = (connection, userId) => {
  return new Promise((resolve, reject) => {

    /* A. stand-alone MySQL tables */
    const singlesSql = `
      SELECT
        mt.id, mt.admin_id, mt.org_id, mt.asset_uuid, mt.mysql_config_id,
        mt.platform, mt.database_name, mt.table_name, mt.created_at,
        mc.username, mc.host,
        NULL AS combined_asset_id,
        NULL AS member_db_ids
      FROM mysql_table_asset  mt
      JOIN mysql_config       mc ON mt.mysql_config_id = mc.id
      WHERE mt.admin_id = ? AND mt.combined_asset_id IS NULL
    `;

    /* B. combined datasets */
    const combinedSql = `
      SELECT
        cta.id                              AS id,
        ANY_VALUE(mt.admin_id)              AS admin_id,
        ANY_VALUE(mt.org_id)                AS org_id,

        /* full list of child UUIDs */
        JSON_ARRAYAGG(mt.asset_uuid)        AS asset_uuid,

        JSON_ARRAYAGG(mt.id)                AS member_db_ids,
        ANY_VALUE(mt.mysql_config_id)       AS mysql_config_id,
        cta.platform,
        ANY_VALUE(mt.database_name)         AS database_name,
        cta.name                            AS table_name,
        MIN(mt.created_at)                  AS created_at,
        ANY_VALUE(mc.username)              AS username,
        ANY_VALUE(mc.host)                  AS host,
        cta.id                              AS combined_asset_id
      FROM combined_table_asset  cta
      JOIN mysql_table_asset     mt ON mt.combined_asset_id = cta.id
      JOIN mysql_config          mc ON mt.mysql_config_id   = mc.id
      WHERE mt.admin_id = ?
      GROUP BY cta.id, cta.name, cta.platform
    `;

    connection.query(singlesSql, [userId], (err1, singles) => {
      if (err1) return reject(err1);

      connection.query(combinedSql, [userId], (err2, combos) => {
        if (err2) return reject(err2);
        resolve([...singles, ...combos]);
      });
    });
  });
};





const getExcelAssets = (connection, userId) => {
  return new Promise((resolve, reject) => {
    const query = `
      SELECT
        id,
        admin_id,
        org_id,
        asset_uuid,
        s3_key,
        platform,
        table_name,
        created_at
      FROM
        excel_table_asset
      WHERE
        admin_id = ?
    `;

    connection.query(query, [userId], (err, rows) => {
      if (err) {
        return reject(err);
      }
      resolve(rows);
    });
  });
};


// const getSnowflakeAssets = (connection, userId) => {
//   return new Promise((resolve, reject) => {
//     const query = `
//       SELECT 
//         st.id, st.admin_id, st.org_id, st.asset_uuid, st.snowflake_config_id, 
//         st.platform, st.warehouse_name, st.database_name, st.schema_name, 
//         st.table_name, st.created_at,
//         sc.account_id, sc.username
//       FROM 
//         snowflake_table_asset st
//       JOIN 
//         snowflake_config sc ON st.snowflake_config_id = sc.id
//       WHERE 
//         st.admin_id = ?
//     `;

//     connection.query(query, [userId], (err, rows) => {
//       if (err) {
//         reject(err);
//       } else {
//         resolve(rows);
//       }
//     });
//   });
// };

// const getMysqlAssets = (connection, userId) => {
//   return new Promise((resolve, reject) => {
//     const query = `
//       SELECT 
//         mt.id, mt.admin_id, mt.org_id, mt.asset_uuid, mt.mysql_config_id,
//         mt.platform, mt.database_name, mt.table_name, mt.created_at,
//         mc.username, mc.host
//       FROM 
//         mysql_table_asset mt
//       JOIN 
//         mysql_config mc ON mt.mysql_config_id = mc.id
//       WHERE 
//         mt.admin_id = ?
//     `;

//     connection.query(query, [userId], (err, rows) => {
//       if (err) {
//         reject(err);
//       } else {
//         resolve(rows);
//       }
//     });
//   });
// };



exports.getAiFlagForDashboard = (req, res) => {
  const dashboardId = req.params.id;

  if (!dashboardId) {
    return res.status(400).json({ error: 'Invalid dashboard id' });
  }

  const conn = connectionProvider.mysqlConnectionStringProvider.getMysqlConnection();

  const sql = `
    SELECT is_ai_enabled
    FROM dashboard_and_asset_info
    WHERE dashboard_info_id = ?
    LIMIT 1
  `;

  conn.query(sql, [dashboardId], (err, rows) => {
    connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(conn);

    if (err) {
      return res.status(500).json({ error: err.message });
    }

    if (!rows.length) {
      return res.status(404).json({ error: `No dashboard found for id ${dashboardId}` });
    }

    /*  tinyint → 0 or 1  */
    return res.json({
      dashboardId,
      isAiEnabled: Number(rows[0].is_ai_enabled)
    });
  });
};


///////////////////////////////////////////////////////////////////////////////////////////////
//// ==================== Get Dataset Info by ID For Datasets =============//////
///////////////////////////////////////////////////////////////////////////////////////////////




exports.getUserDatasetInfoById = async (req, res) => {
  const conn =
    connectionProvider.mysqlConnectionStringProvider.getMysqlConnection();

  const assetId = req.params.id;
  const platform = req.query.platform || req.body.platform;

  if (!assetId) return res.status(400).json({ message: 'ID is required' });
  if (!platform) return res.status(400).json({ message: 'Platform is required' });

  /* ---------- Snowflake SQL ---------------------------------------------- */
  const snowflakeSql = `
    SELECT
      st.id,
      st.asset_uuid,
      st.platform,
      st.warehouse_name,
      st.database_name,
      st.schema_name,
      st.table_name,
      st.table_description,
      st.created_at,
      

      sc.account_id        AS accountId,
      sc.username          AS sf_username,

      NULL                 AS mysql_config_id,
      NULL                 AS mysql_database,
      NULL                 AS mysql_table,
      NULL                 AS mysql_username,
      NULL                 AS mysql_host
    FROM snowflake_table_asset  st
    JOIN snowflake_config       sc ON st.snowflake_config_id = sc.id
    WHERE st.id = ? AND st.platform = 'Snowflake'
    LIMIT 1
  `;

  /* ---------- MySQL SQL --------------------------------------------------- */
  const mysqlSql = `
    SELECT
      mt.id,
      mt.asset_uuid,
      mt.platform,

      NULL                 AS warehouse_name,
      mt.database_name     AS database_name,
      NULL                 AS schema_name,
      NULL                 AS table_name,

      mt.table_name        AS mysql_table,
      mt.table_description,
      mt.created_at,

      NULL                 AS accountId,
      NULL                 AS sf_username,

      mc.id                AS mysql_config_id,
      mt.database_name     AS mysql_database,
      mc.username          AS mysql_username,
      mc.host              AS mysql_host
    FROM mysql_table_asset      mt
    JOIN mysql_config           mc ON mt.mysql_config_id = mc.id
    WHERE mt.id = ? AND mt.platform = 'MySQL'
    LIMIT 1
  `;

  try {
    /* ------------- Route by platform ------------------------------------- */
    if (platform === 'Snowflake') {
      const [rows] = await conn.promise().query(snowflakeSql, [assetId]);
      return rows.length
        ? res.json({ dataset: rows })
        : res.status(404).json({ message: 'Dataset not found for the given id & platform' });
    }

    if (platform === 'MySQL') {
      const [rows] = await conn.promise().query(mysqlSql, [assetId]);
      return rows.length
        ? res.json({ dataset: rows })
        : res.status(404).json({ message: 'Dataset not found for the given id & platform' });
    }

    /* ------------- Unsupported platform ---------------------------------- */
    res.status(400).json({ message: 'Invalid platform. Use Snowflake or MySQL.' });

  } catch (err) {
    console.error('getUserDatasetInfoById:', err);
    res.status(500).send('Internal Server Error');
  } finally {
    connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(conn);
  }
};



///////////////////////////////////////////////////////////////////////////////////////////////
//// ==================== Get Dataset Info by ID For Dashboard =============//////
///////////////////////////////////////////////////////////////////////////////////////////////


exports.getDatasetInfoById = async (req, res) => {
  const conn =
    connectionProvider.mysqlConnectionStringProvider.getMysqlConnection();

  /*  Updated to include the new dashboard_and_asset_info.is_ai_enabled flag */
  const sql = `
  SELECT
    COALESCE(sta.database_name, mta.database_name) AS dataset,
    dai.query_prompt,
    dai.summary_prompt,
    dai.graph_prompt,
    sc.account_id                        AS accountId,
    sc.username                          AS sf_username,
    sta.warehouse_name,
    sta.schema_name,
    mc.id                                AS mysql_config_id,
    mc.username                          AS mysql_username,
    mc.host                              AS mysql_host,
    mta.database_name                    AS mysql_database,
    COALESCE(sta.table_name, mta.table_name, eta.table_name) AS table_name,
    COALESCE(sta.table_description, mta.table_description)   AS table_description,  -- 👈 eta.* removed
    dai.platform                         AS databasePlatform,
    dai.is_ai_enabled                    AS is_ai_enabled
  FROM dashboard_and_asset_info AS dai
  LEFT JOIN snowflake_table_asset sta
         ON dai.platform = 'Snowflake' AND JSON_CONTAINS(dai.asset_id, CAST(sta.id AS JSON))
  LEFT JOIN snowflake_config sc
         ON sta.snowflake_config_id = sc.id
  LEFT JOIN mysql_table_asset mta
         ON dai.platform = 'MySQL' AND JSON_CONTAINS(dai.asset_id, CAST(mta.id AS JSON))
  LEFT JOIN mysql_config mc
         ON mta.mysql_config_id = mc.id
  LEFT JOIN excel_table_asset eta
         ON dai.platform = 'Excel' AND JSON_CONTAINS(dai.asset_id, CAST(eta.id AS JSON))
  WHERE dai.dashboard_info_id = ?
`;


  try {
    const [rows] = await conn.promise().query(sql, [req.params.id]);

    /* Optional: cast tinyint → boolean for cleaner JSON */
    const dataset = rows.map(r => ({
      ...r,
      is_ai_enabled: Boolean(r.is_ai_enabled)
    }));

    res.json({ dataset });
  } catch (err) {
    console.error("getDatasetInfoById:", err);
    res.status(500).send("Internal Server Error");
  } finally {
    connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(conn);
  }
};


////////////////////////////////////////////////////////////////////////////////////////////////
//// --------- Functions to fetch Platforms and Tables when directed to INTERACT -----------////
///////////////////////////////////////////////////////////////////////////////////////////////

exports.getAllTableAssets = function (req, res) {
  const connection = connectionProvider.mysqlConnectionStringProvider.getMysqlConnection();
  const adminId = req.body.userDetails.adminId;
  const organisationId = req.body.userDetails.organisationId;
  const platform = req.body.platform;

  console.log('Fetching table assets for platform:', platform, 'adminId:', adminId, 'organisationId:', organisationId);

  if (!['Snowflake', 'MySQL', 'Excel'].includes(platform)) {
    console.error('Invalid platform specified:', platform);
    connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(connection);
    return res.status(400).json({ error: 'Invalid platform specified' });
  }

  const groupsQuery = `
    SELECT * FROM groups_info WHERE org_id = ? AND category = 1
    UNION
    SELECT gi.* FROM groups_info gi
    INNER JOIN group_user gu ON gi.id = gu.group_id 
    WHERE gi.org_id = ? AND gu.user_id = ?`;

  const groupsPayload = [organisationId, organisationId, adminId];

  connection.query(groupsQuery, groupsPayload, function (err, groups, fields) {
    if (err) {
      console.log("ERROR", err);
      res.status(500).send("Internal Server Error");
      connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(connection);
      return;
    }

    const dynamicGroups = groups.filter((g) => g.category == 1);
    const filteredGroups = groups.filter((g) => g.category == 0);

    dynamicGroups.forEach((r) => {
      const dynamicObject = JSON.parse(r.dynamic_parameter);
      const filterProperties = Object.keys(dynamicObject);
      filterProperties.every((f) => {
        const values = dynamicObject[f];
        let valueToSearch = null;
        if (f == "Job Title") {
          valueToSearch = req.body.userDetails.jobTitle;
        } else if (f == "Location") {
          valueToSearch = req.body.userDetails.location;
        } else if (f == "Department") {
          valueToSearch = req.body.userDetails.department;
        }
        if (values.find((v) => v == valueToSearch)) {
          filteredGroups.push(r);
          return true;
        }
      });
    });

    const groupIds = filteredGroups.map((f) => f.id);

    let query = '';
    let params = [];

    if (platform === 'Snowflake') {
      const grpPlace = groupIds.length ? groupIds.map(() => '?').join(',') : 'NULL';

      const singles = `
    SELECT DISTINCT
      st.id            AS asset_id,
      st.admin_id,
      st.org_id,
      st.created_at,
      st.platform,
      st.warehouse_name,
      st.database_name,
      st.schema_name,
      st.table_name,
      st.snowflake_config_id,
      NULL             AS file_name,
      NULL             AS mysql_config_id,
      NULL             AS s3_key,
      st.asset_uuid,
      NULL             AS combined_asset_id,
      CASE
        WHEN st.admin_id = ? THEN 'owned'
        WHEN afi.id IS NOT NULL THEN 'shared_direct'
        WHEN agfi.id IS NOT NULL THEN 'shared_group'
      END AS access_type
    FROM snowflake_table_asset st
    LEFT JOIN asset_filter_info afi ON (
         st.id = afi.asset_id
      AND afi.platform = 'Snowflake'
      AND afi.user_id  = ?
      AND afi.org_id   = ?
    )
    LEFT JOIN asset_group_filter_info agfi ON (
         st.id = agfi.asset_id
      AND agfi.platform = 'Snowflake'
      AND agfi.org_id   = ?
      AND agfi.groups_info_id IN (${grpPlace})
    )
    WHERE st.combined_asset_id IS NULL
      AND (
        (st.admin_id = ? AND st.org_id = ?) OR
        afi.id  IS NOT NULL                OR
        agfi.id IS NOT NULL
      )
  `;

      const wrappers = `
    SELECT DISTINCT
      GROUP_CONCAT(st.id)       AS asset_id,
      ANY_VALUE(st.admin_id)    AS admin_id,
      ANY_VALUE(st.org_id)      AS org_id,
      MIN(st.created_at)        AS created_at,
      cta.platform,
      ANY_VALUE(st.warehouse_name)  AS warehouse_name,
      ANY_VALUE(st.database_name)   AS database_name,
      ANY_VALUE(st.schema_name)     AS schema_name,
      cta.name                      AS table_name,
      ANY_VALUE(st.snowflake_config_id) AS snowflake_config_id,
      NULL AS file_name,
      NULL AS mysql_config_id,
      NULL AS s3_key,
      NULL AS asset_uuid,
      cta.id AS combined_asset_id,
      CASE
        WHEN MAX(CASE WHEN st.admin_id = ? THEN 1 ELSE 0 END) = 1 THEN 'owned'
        WHEN afi.id  IS NOT NULL THEN 'shared_direct'
        WHEN agfi.id IS NOT NULL THEN 'shared_group'
      END AS access_type
    FROM combined_table_asset        cta
    JOIN snowflake_table_asset       st  ON st.combined_asset_id = cta.id
    LEFT JOIN asset_filter_info      afi ON (
         cta.id = afi.asset_id
      AND afi.platform = 'Snowflake'
      AND afi.user_id  = ?
      AND afi.org_id   = ?
    )
    LEFT JOIN asset_group_filter_info agfi ON (
         cta.id = agfi.asset_id
      AND agfi.platform = 'Snowflake'
      AND agfi.org_id   = ?
      AND agfi.groups_info_id IN (${grpPlace})
    )
    WHERE (
      (st.admin_id = ? AND st.org_id = ?) OR
      afi.id  IS NOT NULL OR
      agfi.id IS NOT NULL
    )
    GROUP BY cta.id, cta.name, cta.platform, afi.id, agfi.id
  `;

      query = `${singles} UNION ${wrappers} ORDER BY created_at DESC`;
      params = [
        adminId,
        adminId, organisationId,
        organisationId, ...groupIds,
        adminId, organisationId,
        adminId,
        adminId, organisationId,
        organisationId, ...groupIds,
        adminId, organisationId
      ];

    } else if (platform === 'MySQL') {
      const grpPlace = groupIds.length ? groupIds.map(() => '?').join(',') : 'NULL';

      const singles = `
    SELECT DISTINCT
      mt.id            AS asset_id,
      mt.admin_id,
      mt.org_id,
      mt.created_at,
      mt.platform,
      NULL             AS warehouse_name,
      mt.database_name,
      NULL             AS schema_name,
      mt.table_name,
      NULL             AS snowflake_config_id,
      NULL             AS file_name,
      mt.mysql_config_id,
      NULL             AS s3_key,
      mt.asset_uuid,
      NULL             AS combined_asset_id,
      CASE
        WHEN mt.admin_id = ? THEN 'owned'
        WHEN afi.id IS NOT NULL THEN 'shared_direct'
        WHEN agfi.id IS NOT NULL THEN 'shared_group'
      END AS access_type
    FROM mysql_table_asset mt
    LEFT JOIN asset_filter_info afi ON (
         mt.id = afi.asset_id
      AND afi.platform = 'MySQL'
      AND afi.user_id  = ?
      AND afi.org_id   = ?
    )
    LEFT JOIN asset_group_filter_info agfi ON (
         mt.id = agfi.asset_id
      AND agfi.platform = 'MySQL'
      AND agfi.org_id   = ?
      AND agfi.groups_info_id IN (${grpPlace})
    )
    WHERE mt.combined_asset_id IS NULL
      AND (
        (mt.admin_id = ? AND mt.org_id = ?) OR
        afi.id  IS NOT NULL OR
        agfi.id IS NOT NULL
      )
  `;

      const wrappers = `
    SELECT DISTINCT
      GROUP_CONCAT(mt.id)        AS asset_id,
      ANY_VALUE(mt.admin_id)     AS admin_id,
      ANY_VALUE(mt.org_id)       AS org_id,
      MIN(mt.created_at)         AS created_at,
      cta.platform,
      NULL AS warehouse_name,
      ANY_VALUE(mt.database_name) AS database_name,
      NULL AS schema_name,
      cta.name                   AS table_name,
      NULL AS snowflake_config_id,
      NULL AS file_name,
      ANY_VALUE(mt.mysql_config_id) AS mysql_config_id,
      NULL AS s3_key,
      NULL AS asset_uuid,
      cta.id AS combined_asset_id,
      CASE
        WHEN MAX(CASE WHEN mt.admin_id = ? THEN 1 ELSE 0 END) = 1 THEN 'owned'
        WHEN afi.id IS NOT NULL THEN 'shared_direct'
        WHEN agfi.id IS NOT NULL THEN 'shared_group'
      END AS access_type
    FROM combined_table_asset        cta
    JOIN mysql_table_asset           mt  ON mt.combined_asset_id = cta.id
    LEFT JOIN asset_filter_info      afi ON (
         cta.id = afi.asset_id
      AND afi.platform = 'MySQL'
      AND afi.user_id  = ?
      AND afi.org_id   = ?
    )
    LEFT JOIN asset_group_filter_info agfi ON (
         cta.id = agfi.asset_id
      AND agfi.platform = 'MySQL'
      AND agfi.org_id   = ?
      AND agfi.groups_info_id IN (${grpPlace})
    )
    WHERE (
      (mt.admin_id = ? AND mt.org_id = ?) OR
      afi.id  IS NOT NULL OR
      agfi.id IS NOT NULL
    )
    GROUP BY cta.id, cta.name, cta.platform, afi.id, agfi.id
  `;

      query = `${singles} UNION ${wrappers} ORDER BY created_at DESC`;
      params = [
        adminId,
        adminId, organisationId,
        organisationId, ...groupIds,
        adminId, organisationId,
        adminId,
        adminId, organisationId,
        organisationId, ...groupIds,
        adminId, organisationId
      ];
    }

    else if (platform === 'Excel') {
      query = `
        SELECT DISTINCT
          ex.id AS asset_id,
          ex.admin_id,
          ex.org_id,
          ex.created_at,
          ex.platform,
          NULL AS warehouse_name,
          NULL AS database_name,
          NULL AS schema_name,
          ex.table_name,
          NULL AS snowflake_config_id,
          NULL AS file_name,
          NULL AS mysql_config_id,
          ex.s3_key,
          ex.asset_uuid,
          NULL AS combined_asset_id,
          CASE 
            WHEN ex.admin_id = ? THEN 'owned'
            WHEN afi.id IS NOT NULL THEN 'shared_direct'
            WHEN agfi.id IS NOT NULL THEN 'shared_group'
          END AS access_type
        FROM excel_table_asset ex
        LEFT JOIN asset_filter_info afi ON (
          ex.id = afi.asset_id 
          AND afi.platform = 'Excel' 
          AND afi.user_id = ? 
          AND afi.org_id = ?
        )
        LEFT JOIN asset_group_filter_info agfi ON (
          ex.id = agfi.asset_id 
          AND agfi.platform = 'Excel' 
          AND agfi.org_id = ? 
          AND agfi.groups_info_id IN (${groupIds.length ? groupIds.map(() => '?').join(',') : 'NULL'})
        )
        WHERE (
          (ex.admin_id = ? AND ex.org_id = ?)
          OR
          afi.id IS NOT NULL
          OR
          agfi.id IS NOT NULL
        )
        ORDER BY ex.created_at DESC`;

      params = [
        adminId,
        adminId, organisationId,
        organisationId, ...groupIds,
        adminId, organisationId
      ];
    }

    connection.query(query, params, (err, rows) => {
      connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(connection);

      if (err) {
        console.error('Error fetching table assets:', err);
        return res.status(500).json({ error: 'Internal Server Error' });
      }

      console.log('Found tables:', rows.length);
      if (rows.length) {
        res.status(200).json(rows);
      } else {
        res.status(404).json({
          message: `No accessible tables found for platform "${platform}".`
        });
      }
    });
  });
};

exports.getUserPlatforms = function (req, res) {
  const connection =
    connectionProvider.mysqlConnectionStringProvider.getMysqlConnection();

  const { adminId, organisationId } = req.body.userDetails || {};

  if (!adminId) return res.status(401).json({ message: 'Unauthorized' });

  /* ① fetch user + dynamic groups (unchanged) */
  const groupsSql = `
    SELECT * FROM groups_info WHERE org_id = ? AND category = 1
    UNION
    SELECT gi.* FROM groups_info gi
      JOIN group_user gu ON gi.id = gu.group_id
     WHERE gi.org_id = ? AND gu.user_id = ?
  `;
  const groupPayload = [organisationId, organisationId, adminId];

  connection.query(groupsSql, groupPayload, (err, groups) => {
    if (err) {
      console.error(err);
      connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(connection);
      return res.status(500).send('Internal Server Error');
    }

    /* ② resolve dynamic groups (unchanged) */
    const dyn = groups.filter(g => g.category == 1);
    const filt = groups.filter(g => g.category == 0);

    dyn.forEach(r => {
      const dynObj = JSON.parse(r.dynamic_parameter);
      const matches = Object.keys(dynObj).some(f => {
        const val = req.body.userDetails[f.replace(' ', '').toLowerCase()];
        return dynObj[f].includes(val);
      });
      if (matches) filt.push(r);
    });
    const groupIds = filt.map(g => g.id);

    /* ③ gather distinct platforms – singles + wrappers */
    const platformSql = `
      SELECT DISTINCT platform FROM (
        
        SELECT platform FROM snowflake_table_asset WHERE admin_id = ? AND org_id = ?
        UNION  SELECT platform FROM mysql_table_asset     WHERE admin_id = ? AND org_id = ?
        UNION  SELECT platform FROM excel_table_asset     WHERE admin_id = ? AND org_id = ?

        /* directly shared singles */
        UNION  SELECT platform FROM asset_filter_info
               WHERE user_id = ? AND org_id = ?

        /* group-shared singles */
        UNION  SELECT platform FROM asset_group_filter_info
               WHERE org_id = ? AND groups_info_id IN (${groupIds.length ? groupIds.map(() => '?').join(',') : 'NULL'})

        /* combined wrappers owned by user (via any child) */
        UNION  SELECT cta.platform
                 FROM combined_table_asset cta
                 JOIN snowflake_table_asset st ON st.combined_asset_id = cta.id
                WHERE st.admin_id = ? AND st.org_id = ?
        UNION  SELECT cta.platform
                 FROM combined_table_asset cta
                 JOIN mysql_table_asset     mt ON mt.combined_asset_id = cta.id
                WHERE mt.admin_id = ? AND mt.org_id = ?
      ) AS all_platforms
    `;

    const p = [
      /* owned singles */
      adminId, organisationId,
      adminId, organisationId,
      adminId, organisationId,

      /* direct shares */
      adminId, organisationId,

      /* group shares */
      organisationId, ...groupIds,

      /* wrappers (Snowflake + MySQL) */
      adminId, organisationId,
      adminId, organisationId
    ];

    connection.query(platformSql, p, (e2, rows) => {
      connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(connection);
      if (e2) {
        console.error('Error fetching platforms', e2);
        return res.status(500).json({ error: 'Internal Server Error' });
      }
      res.status(200).json(rows);
    });
  });
};



///////////////////////////////////////////////////////////////////////////////////////////////
//// ==================== Save/ Update Dashboards for DOMO =============//////
///////////////////////////////////////////////////////////////////////////////////////////////

exports.saveDashboardDetailsWithAttributes = async function (req, res) {
  const connection =
    connectionProvider.mysqlConnectionStringProvider.getMysqlConnection();
  const query = "select * from dashboard_info where dashboard_embed_id = ?";
  const load = req.body.dashboardEmbedId;
  const usersToExclude = req.body.excludeUsers;
  connection.query(query, load, function (err, rows, fields) {
    if (err) {
      res.status(500).send("Internal Server Error");
      connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
        connection
      );
    }
    if (rows.length) {
      res.status(200).json({ message: "Dashboard already exists" });
      connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
        connection
      );
    } else {
      const queryStatement =
        "insert into dashboard_info (dashboard_name,dashboard_embed_id,org_id,admin_id,trusted_attribute,dashboard_platform_flag) values (?,?,?,?,?,?)";
      const payload = [
        req.body.dashboardName,
        req.body.dashboardEmbedId,
        req.body.userDetails.organisationId,
        req.body.userDetails.adminId,
        1,
        0,
      ];
      connection.query(queryStatement, payload, function (err, rows, fields) {
        if (err) {
          res.status(500).send("Internal Server Error");
          connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
            connection
          );
        }
        var insertId = rows.insertId;
        const queryStatement1 =
          "INSERT INTO trusted_attribute_info (dashboard_info_id, filter_info) values (?,?)";
        const payload1 = [
          insertId,
          JSON.stringify([
            {
              column: req.body.trustedAttributeColumnName,
              operator: "IN",
              values: [req.body.trustedAttributeValue.toLowerCase()],
            },
          ]),
        ];
        connection.query(
          queryStatement1,
          payload1,
          function (err, rows1, fields) {
            if (err) {
              res.status(500).send("Internal Server Error");
              connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
                connection
              );
            } else if (usersToExclude.length > 0) {
              var rowId = rows1.insertId;
              const payloadToQuery = usersToExclude.map((user) => [
                user.value,
                rowId,
                insertId,
              ]);
              // console.log("payloadToQuery", payloadToQuery);
              const queryStatement2 =
                "INSERT INTO trusted_attribute_excluded_users (excluded_user_id, trusted_row_id, dashboard_id) values ?";
              connection.query(
                queryStatement2,
                [payloadToQuery],
                function (err, rows2, fields) {
                  if (err) {
                    res.status(500).send("Internal Server Error");
                    // console.log("ERROR4321", err);
                    connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
                      connection
                    );
                  } else {
                    res.json({ message: "saved", insertId });
                    connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
                      connection
                    );
                  }
                }
              );
            } else {
              res.json({ message: "saved", insertId });
              connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
                connection
              );
            }
          }
        );
      });
    }
  });
};


exports.saveDashboardDetails = async (req, res) => {
  const conn =
    connectionProvider.mysqlConnectionStringProvider.getMysqlConnection();

  try {
    /* ─── DUP CHECK ───────────────────────────────────────────────────── */
    const [dup] = await conn.promise().query(
      `SELECT 1 FROM dashboard_info
        WHERE dashboard_embed_id = ? AND org_id = ?`,
      [req.body.dashboardEmbedId, req.body.userDetails.organisationId]
    );
    if (dup.length)
      return res.status(409).json({ message: "Dashboard already exists" });

    await conn.promise().beginTransaction();

    /* default to 0 when front-end sends nothing */
    const aiFlag = Number(req.body.ai_is_enabled ?? 0);

    /* ─── INSERT   dashboard_info  (the *right* table) ───────────── */
    const [infoRes] = await conn.promise().query(
      `INSERT INTO dashboard_info
         (dashboard_name, dashboard_embed_id, org_id, admin_id,
          trusted_attribute, dashboard_platform_flag)
       VALUES (?,?,?,?,?,?)`,
      [
        req.body.dashboardName,
        req.body.dashboardEmbedId,
        req.body.userDetails.organisationId,
        req.body.userDetails.adminId,
        0,
        0                           /* DOMO platform flag */
      ]
    );
    const dashboardInfoId = infoRes.insertId;



    /* ================================================================
       0️⃣  FAST-PATH  “existing assets” (any platform)
       ================================================================ */

    /* fast-exit when AI is OFF and user didn’t send DB info */          // 🆕
    if (aiFlag === 0 && !req.body.databasePlatform && !req.body.assetIds) {
      await conn.promise().commit();
      return res.status(201).json({ message: "saved", insertId: dashboardInfoId });
    }


    if (Array.isArray(req.body.assetIds) && req.body.assetIds.length) {
      const assetJSON = JSON.stringify(req.body.assetIds);

      await conn.promise().query(
        `INSERT INTO dashboard_and_asset_info
           (dashboard_info_id, asset_id, platform,
         query_prompt, summary_prompt, graph_prompt,
            is_ai_enabled)
         VALUES (?,?,?,?,?,?,?)`,
        [
          dashboardInfoId,
          assetJSON,
          req.body.databasePlatform,            /* Snowflake / MySQL / Excel */
          req.body.queryPrompt ?? null,
          req.body.summaryPrompt ?? null,
          req.body.graphPrompt ?? null,
          aiFlag
        ]
      );

      await conn.promise().commit();
      return res.status(201).json({ message: "saved", insertId: dashboardInfoId });
    }

    /* ================================================================
       1️⃣  N E W   S N O W F L A K E
       ================================================================ */
    if (req.body.databasePlatform === "Snowflake") {
      const { accountId, warehouse, database, schema } = req.body;
      const tables =
        Array.isArray(req.body.tables) && req.body.tables.length
          ? req.body.tables
          : [];

      if (!accountId || !warehouse || !database || !schema || !tables.length) {
        await conn.promise().rollback();
        return res.status(400).json({
          message: "Missing Snowflake account / warehouse / database / schema / table"
        });
      }

      /* config row */
      const [[cfg]] = await conn.promise().query(
        `SELECT id FROM snowflake_config
          WHERE admin_id = ? AND account_id = ?`,
        [req.body.userDetails.adminId, accountId]
      );
      if (!cfg) {
        await conn.promise().rollback();
        return res.status(404).json({ message: "Snowflake configuration not found" });
      }
      const snowflakeConfigId = cfg.id;

      /* asset rows */
      const assetRows = tables.map(({ tableName, tableDescription }) => [
        req.body.userDetails.adminId,
        req.body.userDetails.organisationId,
        snowflakeConfigId,
        "Snowflake",
        warehouse,
        database,
        schema,
        tableName,
        tableDescription ?? null,
        uuidv4()
      ]);
      const [assetRes] = await conn.promise().query(
        `INSERT INTO snowflake_table_asset
           (admin_id, org_id, snowflake_config_id, platform,
            warehouse_name, database_name, schema_name,
            table_name, table_description, asset_uuid)
         VALUES ?`,
        [assetRows]
      );
      const firstId = assetRes.insertId;
      const assetIds = assetRows.map((_, i) => firstId + i);
      const assetJSON = JSON.stringify(assetIds);

      await conn.promise().query(
        `INSERT INTO dashboard_and_asset_info
           (dashboard_info_id, asset_id, platform,
            query_prompt, summary_prompt, graph_prompt)
         VALUES (?,?,?,?,?,?)`,
        [
          dashboardInfoId,
          assetJSON,
          "Snowflake",
          req.body.queryPrompt ?? null,
          req.body.summaryPrompt ?? null,
          req.body.graphPrompt ?? null
        ]
      );
    }

    /* ================================================================
       2️⃣  N E W   M y S Q L
       ================================================================ */
    else if (req.body.databasePlatform === "MySQL") {
      // const { mysqlConfigId, mysqlDatabase } = req.body;
      // const tables =
      //   Array.isArray(req.body.tables) && req.body.tables.length
      //     ? req.body.tables
      //     : [];

      // if (!mysqlConfigId || !mysqlDatabase || !tables.length) {
      //   await conn.promise().rollback();
      //   return res.status(400).json({
      //     message: "Missing MySQL config / database / table"
      //   });
      // }

      const mysqlConfigId = req.body.mysqlConfigId;
      const mysqlDatabase = req.body.mysqlDatabase;
      const tables = Array.isArray(req.body.tables) && req.body.tables.length > 0
        ? req.body.tables
        : [];

      if (!mysqlConfigId && mysqlConfigId !== 0) {
        await conn.promise().rollback();
        return res.status(400).json({ message: "Missing MySQL config ID" });
      }

      if (!mysqlDatabase) {
        await conn.promise().rollback();
        return res.status(400).json({ message: "Missing MySQL database" });
      }

      if (tables.length === 0) {
        await conn.promise().rollback();
        return res.status(400).json({ message: "Missing MySQL tables" });
      }

      /* verify config */
      const [[cfg]] = await conn.promise().query(
        `SELECT id FROM mysql_config
          WHERE admin_id = ? AND id = ?`,
        [req.body.userDetails.adminId, mysqlConfigId]
      );
      if (!cfg) {
        await conn.promise().rollback();
        return res.status(404).json({ message: "MySQL configuration not found" });
      }

      /* asset rows */
      const assetRows = tables.map(({ tableName, tableDescription }) => [
        req.body.userDetails.adminId,
        req.body.userDetails.organisationId,
        mysqlConfigId,
        "MySQL",
        mysqlDatabase,
        tableName,
        tableDescription ?? null,
        uuidv4()
      ]);
      const [assetRes] = await conn.promise().query(
        `INSERT INTO mysql_table_asset
           (admin_id, org_id, mysql_config_id, platform,
            database_name, table_name, table_description, asset_uuid)
         VALUES ?`,
        [assetRows]
      );
      const firstId = assetRes.insertId;
      const assetIds = assetRows.map((_, i) => firstId + i);
      const assetJSON = JSON.stringify(assetIds);

      await conn.promise().query(
        `INSERT INTO dashboard_and_asset_info
           (dashboard_info_id, asset_id, platform,
            query_prompt, summary_prompt, graph_prompt, is_ai_enabled)
         VALUES (?,?,?,?,?,?,?)`,
        [
          dashboardInfoId,
          assetJSON,
          "MySQL",
          req.body.queryPrompt ?? null,
          req.body.summaryPrompt ?? null,
          req.body.graphPrompt ?? null,
          aiFlag
        ]
      );
    }

    /* ================================================================
       3️⃣  N E W   E X C E L
       ================================================================ */
    else if (req.body.databasePlatform === "Excel") {
      const file = req.file;
      if (!file) {
        await conn.promise().rollback();
        return res.status(400).json({ message: "No Excel file uploaded" });
      }
      try {
        const buf = fs.readFileSync(file.path);
        const s3Key = `excel-${file.originalname}-${uuidv4()}`;
        const uuid = uuidv4();

        await s3Client.send(new PutObjectCommand({
          Bucket: process.env.S3_BUCKET,
          Key: s3Key,
          Body: buf
        }));
        await unlink(file.path).catch(() => { });

        const [assetRes] = await conn.promise().query(
          `INSERT INTO excel_table_asset
             (admin_id, org_id, asset_uuid, s3_key,
              platform, table_name, created_at)
           VALUES (?,?,?,?,?,?,NOW())`,
          [
            req.body.userDetails.adminId,
            req.body.userDetails.organisationId,
            uuid,
            s3Key,
            "Excel",
            file.originalname
          ]
        );
        const assetJSON = JSON.stringify([assetRes.insertId]);

        await conn.promise().query(
          `INSERT INTO dashboard_and_asset_info
             (dashboard_info_id, asset_id, platform,
              query_prompt, summary_prompt, graph_prompt)
           VALUES (?,?,?,?,?,?)`,
          [
            dashboardInfoId,
            assetJSON,
            "Excel",
            req.body.queryPrompt ?? null,
            req.body.summaryPrompt ?? null,
            req.body.graphPrompt ?? null
          ]
        );
      } catch (exErr) {
        await conn.promise().rollback();
        if (file && fs.existsSync(file.path)) await unlink(file.path).catch(() => { });
        console.error("Excel branch error:", exErr);
        return res.status(500).json({ message: "Internal Server Error" });
      }
    }

    /* ─── COMMIT ─────────────────────────────────────────────────────── */
    await conn.promise().commit();
    res.status(201).json({ message: "saved", insertId: dashboardInfoId });
  } catch (err) {
    console.error("saveDashboardDetails:", err);
    await conn.promise().rollback();
    res.status(500).send("Internal Server Error");
  } finally {
    connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(conn);
  }
};


exports.editDashboard = async (req, res) => {
  const dashboardId = req.params.dashboardId;

  /* ─────────────────────────── unpack body ─────────────────────────── */
  const {
    /* generic */
    dashboardName,
    dashboardEmbedId,
    isTrustedChecked,
    trustedAttributeColumnName,
    trustedAttributeValue,
    excludeUsers = [],

    /* prompts */
    queryPrompt,
    summaryPrompt,
    graphPrompt,

    /* AI toggle */
    ai_is_enabled,

    /* db-platform */
    databasePlatform,

    /* ── Snowflake ── */
    accountId,
    warehouse,
    database,
    schema,
    table,
    tables,

    /* ── MySQL ── */
    mysqlConfigId,
    mysqlDatabase,
    mysqlTable,
    mysqlTables,

    /* context */
    userDetails: { adminId, organisationId }
  } = req.body;

  const conn =
    connectionProvider.mysqlConnectionStringProvider.getMysqlConnection();

  /* safe-parse helper */
  const safeParse = (x) => {
    try {
      return Array.isArray(x) ? x : JSON.parse(x);
    } catch {
      return [];
    }
  };

  try {
    await conn.promise().beginTransaction();

    /* ─── 0. prevent duplicate embed-id within org ───────────────── */
    const [dup] = await conn.promise().query(
      `SELECT 1
         FROM dashboard_info
        WHERE dashboard_embed_id = ?
          AND org_id            = ?
          AND id               <> ?`,
      [dashboardEmbedId, organisationId, dashboardId]
    );
    if (dup.length) {
      await conn.promise().rollback();
      return res.status(409).json({ message: "Dashboard already exists" });
    }

    /* ─── 1. trusted-attribute toggle / exclude-users ────────────── */
    const [currTA] = await conn.promise().query(
      `SELECT id
         FROM trusted_attribute_info
        WHERE dashboard_info_id = ?`,
      [dashboardId]
    );

    const filterJson = JSON.stringify([
      {
        column: trustedAttributeColumnName,
        operator: "IN",
        values: [String(trustedAttributeValue || "").toLowerCase()]
      }
    ]);

    let trustedRowId = currTA[0]?.id ?? null;

    if (isTrustedChecked) {
      if (trustedRowId) {
        await conn.promise().query(
          `UPDATE trusted_attribute_info
              SET filter_info = ?
            WHERE id = ?`,
          [filterJson, trustedRowId]
        );
      } else {
        const [ins] = await conn.promise().query(
          `INSERT INTO trusted_attribute_info
             (dashboard_info_id, filter_info)
           VALUES (?,?)`,
          [dashboardId, filterJson]
        );
        trustedRowId = ins.insertId;
      }

      await conn.promise().query(
        `DELETE FROM trusted_attribute_excluded_users WHERE dashboard_id = ?`,
        [dashboardId]
      );
      if (excludeUsers.length) {
        const exRows = excludeUsers.map((u) => [
          trustedRowId,
          u.value,
          dashboardId
        ]);
        await conn.promise().query(
          `INSERT INTO trusted_attribute_excluded_users
             (trusted_row_id, excluded_user_id, dashboard_id)
           VALUES ?`,
          [exRows]
        );
      }
    } else {
      if (trustedRowId) {
        await conn
          .promise()
          .query(`DELETE FROM trusted_attribute_info WHERE id = ?`, [
            trustedRowId
          ]);
      }
      await conn
        .promise()
        .query(
          `DELETE FROM trusted_attribute_excluded_users WHERE dashboard_id = ?`,
          [dashboardId]
        );
    }

    /* ─── 2. update dashboard_info basics ───────────────────────── */
    await conn.promise().query(
      `UPDATE dashboard_info
          SET dashboard_name     = ? ,
              dashboard_embed_id = ? ,
              trusted_attribute  = ?
        WHERE id = ?`,
      [dashboardName, dashboardEmbedId, isTrustedChecked ? 1 : 0, dashboardId]
    );

    /* ─── 3. fetch current link-row & asset IDs ─────────────────── */
    const [linkRows] = await conn.promise().query(
      `SELECT id, asset_id
         FROM dashboard_and_asset_info
        WHERE dashboard_info_id = ?`,
      [dashboardId]
    );
    const linkRowId = linkRows[0]?.id ?? null;
    const oldAssetArr = safeParse(linkRows[0]?.asset_id) || [];

    /* ─────────────────────────────────────────────────────────
        USER DISABLED AI  →  simply flip the flag to 0
       ───────────────────────────────────────────────────────── */
    if (Number(ai_is_enabled) === 0) {                       // 🆕
      if (linkRowId) {
        await conn.promise().query(
          `UPDATE dashboard_and_asset_info
            SET is_ai_enabled = 0
          WHERE id = ?`,
          [linkRowId]
        );
      }
      /* keep every existing prompt  asset row intact */
      await conn.promise().commit();
      return res.status(200).json({ message: "updated" });
    }


    let newAssetArr = [];   /* final list of ids (order = UI order) */

    /* ========  S N O W F L A K E  ================================= */
    if (databasePlatform === "Snowflake") {
      const tblArr =
        Array.isArray(tables) && tables.length
          ? tables
          : table
            ? [{ tableName: table, tableDescription: "" }]
            : [];

      if (!tblArr.length || !accountId || !warehouse || !database || !schema) {
        await conn.promise().rollback();
        return res.status(400).json({
          message:
            "Missing Snowflake account / warehouse / database / schema / table"
        });
      }

      /* ensure configuration row exists */
      const [cfg] = await conn.promise().query(
        `SELECT id
           FROM snowflake_config
          WHERE admin_id = ? AND account_id = ?`,
        [adminId, accountId]
      );
      if (!cfg.length) {
        await conn.promise().rollback();
        return res
          .status(404)
          .json({ message: "Snowflake configuration not found" });
      }
      const snowflakeConfigId = cfg[0].id;

      /* load existing rows for this dash */
      const [existRows] = oldAssetArr.length
        ? await conn.promise().query(
          `SELECT id, table_name
               FROM snowflake_table_asset
              WHERE id IN (?)`,
          [oldAssetArr]
        )
        : [[]];

      const existMap = new Map(existRows.map((r) => [r.table_name, r]));

      /* loop through current UI order */
      for (const t of tblArr) {
        const existing = existMap.get(t.tableName);
        if (existing) {
          /* -> UPDATE */
          await conn.promise().query(
            `UPDATE snowflake_table_asset
                SET snowflake_config_id = ? ,
                    platform            = 'Snowflake',
                    warehouse_name      = ? ,
                    database_name       = ? ,
                    schema_name         = ? ,
                    table_description   = ? 
              WHERE id = ?`,
            [
              snowflakeConfigId,
              warehouse,
              database,
              schema,
              t.tableDescription || "",
              existing.id
            ]
          );
          newAssetArr.push(existing.id);
          existMap.delete(t.tableName);         // mark as handled
        } else {
          /* -> INSERT */
          const [ins] = await conn.promise().query(
            `INSERT INTO snowflake_table_asset
               (admin_id, org_id, snowflake_config_id, platform,
                warehouse_name, database_name, schema_name,
                table_name, table_description, asset_uuid)
             VALUES (?,?,?,?,?,?,?,?,?,?)`,
            [
              adminId,
              organisationId,
              snowflakeConfigId,
              "Snowflake",
              warehouse,
              database,
              schema,
              t.tableName,
              t.tableDescription || "",
              uuidv4()
            ]
          );
          newAssetArr.push(ins.insertId);
        }
      }

      /* delete any leftovers (= tables the user removed) */
      const idsToDelete = Array.from(existMap.values()).map((r) => r.id);
      if (idsToDelete.length) {
        await conn.promise().query(
          `DELETE FROM snowflake_table_asset WHERE id IN (?)`,
          [idsToDelete]
        );
      }
    }

    /* ========  M y S Q L  ======================================== */
    /* ========  M y S Q L  ======================================== */
    else if (databasePlatform === "MySQL") {
      // ✅ Use 'tables' instead of 'mysqlTables'/'mysqlTable'
      const tblArr = Array.isArray(tables) && tables.length
        ? tables
        : [];

      console.log("MySQL edit payload:", {
        mysqlConfigId,
        mysqlDatabase,
        tables,
        tblArr
      });

      if (!mysqlConfigId || !mysqlDatabase || !tblArr.length) {
        await conn.promise().rollback();
        return res.status(400).json({
          message: "Missing MySQL config / database / table"
        });
      }

      /* confirm config row exists */
      const [cfg] = await conn.promise().query(
        `SELECT id
       FROM mysql_config
      WHERE admin_id = ? AND id = ?`,
        [adminId, mysqlConfigId]
      );
      if (!cfg.length) {
        await conn.promise().rollback();
        return res
          .status(404)
          .json({ message: "MySQL configuration not found" });
      }

      /* fetch current */
      const [existRows] = oldAssetArr.length
        ? await conn.promise().query(
          `SELECT id, table_name
             FROM mysql_table_asset
            WHERE id IN (?)`,
          [oldAssetArr]
        )
        : [[]];

      const existMap = new Map(existRows.map((r) => [r.table_name, r]));

      for (const t of tblArr) {
        const existing = existMap.get(t.tableName);
        if (existing) {
          /* UPDATE */
          await conn.promise().query(
            `UPDATE mysql_table_asset
            SET mysql_config_id  = ? ,
                platform         = 'MySQL',
                database_name    = ? ,
                table_description= ?
          WHERE id = ?`,
            [mysqlConfigId, mysqlDatabase, t.tableDescription || "", existing.id]
          );
          newAssetArr.push(existing.id);
          existMap.delete(t.tableName);
        } else {
          /* INSERT */
          const [ins] = await conn.promise().query(
            `INSERT INTO mysql_table_asset
           (admin_id, org_id, mysql_config_id, platform,
            database_name, table_name, table_description, asset_uuid)
         VALUES (?,?,?,?,?,?,?,?)`,
            [
              adminId,
              organisationId,
              mysqlConfigId,
              "MySQL",
              mysqlDatabase,
              t.tableName,
              t.tableDescription || "",
              uuidv4()
            ]
          );
          newAssetArr.push(ins.insertId);
        }
      }

      const idsToDelete = Array.from(existMap.values()).map((r) => r.id);
      if (idsToDelete.length) {
        await conn.promise().query(
          `DELETE FROM mysql_table_asset WHERE id IN (?)`,
          [idsToDelete]
        );
      }
    }

    /* ─── 4. upsert dashboard_and_asset_info link row ───────────── */
    const assetJson = JSON.stringify(newAssetArr);

    if (linkRowId) {
      await conn.promise().query(
        `UPDATE dashboard_and_asset_info
            SET asset_id       = ? ,
                platform       = ? ,
                query_prompt   = ? ,
                summary_prompt = ? ,
                graph_prompt   = ? ,
                is_ai_enabled  = 1
          WHERE id = ?`,
        [
          assetJson,
          databasePlatform,
          queryPrompt ?? null,
          summaryPrompt ?? null,
          graphPrompt ?? null,
          linkRowId
        ]
      );
    } else {
      await conn.promise().query(
        `INSERT INTO dashboard_and_asset_info
           (dashboard_info_id, asset_id, platform,
            query_prompt, summary_prompt, graph_prompt,
            is_ai_enabled)                           
         VALUES (?,?,?,?,?,?,?)`,
        [
          dashboardId,
          assetJson,
          databasePlatform,
          queryPrompt ?? null,
          summaryPrompt ?? null,
          graphPrompt ?? null,
          1
        ]
      );
    }

    /* ─── 5. commit ─────────────────────────────────────────────── */
    await conn.promise().commit();
    res.status(200).json({ message: "updated" });
  } catch (err) {
    console.error("editDashboard:", err);
    await conn.promise().rollback();
    res.status(500).send("Internal Server Error");
  } finally {
    connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(conn);
  }
};



///////////////////////////////////////////////////////////////////////////////////////////////
//// ==================== Save / Update Dashboards for PowerBi =============//////
///////////////////////////////////////////////////////////////////////////////////////////////



exports.savePowerbiDashboardDetailsWithSingleRole = async (req, res) => {
  const {
    dashboardName,
    reportId,
    workspaceId,
    dashboardRole,

    databasePlatform = "Snowflake",

    /* Snowflake */
    accountId, warehouse, database, schema, tables = [],

    /* MySQL    */
    mysqlConfigId, mysqlDatabase, mysqlTables = [],

    /* asset fast-path */
    assetIds = [],

    queryPrompt, summaryPrompt, graphPrompt,
    ai_is_enabled = 0,

    userDetails: { adminId, organisationId }
  } = req.body;

  const aiFlag = Number(ai_is_enabled ?? 0);          /* tinyint → 0/1 */
  const conn =
    connectionProvider.mysqlConnectionStringProvider.getMysqlConnection();

  try {
    /* ── duplicate check ── */
    const [dup] = await conn.promise().query(
      `SELECT 1 FROM dashboard_info
        WHERE dashboard_embed_id = ? AND org_id = ?`,
      [reportId, organisationId]
    );
    if (dup.length)
      return res.status(409).json({ message: "Dashboard already exixts" });

    await conn.promise().beginTransaction();

    /* 1️⃣  dashboard_info row (platform_flag 1 = Power BI) */
    const [infoRes] = await conn.promise().query(
      `INSERT INTO dashboard_info
         (dashboard_name, dashboard_embed_id, org_id, admin_id,
          trusted_attribute, workspace_id, dashboard_platform_flag, single_role)
       VALUES (?,?,?,?,?,?,?,?)`,
      [
        dashboardName, reportId, organisationId, adminId,
        0, workspaceId, 1, dashboardRole
      ]
    );
    const dashboardInfoId = infoRes.insertId;

    /* ╭──────────────────────────────────────────────────────────╮
       │  FAST-PATH ► no AI  and  no DB payload → commit & exit   │
       ╰──────────────────────────────────────────────────────────╯ */
    if (
      aiFlag === 0 &&
      !databasePlatform &&
      !Array.isArray(assetIds) &&
      !req.file
    ) {
      await conn.promise().commit();
      return res
        .status(201)
        .json({ message: "saved", insertId: dashboardInfoId });
    }

    /* holder for generated asset IDs */
    let producedAssetIds = [];

    /* ╭──────────────────────────────────────────────────────────╮
       │  0️⃣  “Select from configured” (any platform)            │
       ╰──────────────────────────────────────────────────────────╯ */
    if (Array.isArray(assetIds) && assetIds.length) {
      producedAssetIds = assetIds;                /* skip to link row */
    }

    /* ╭──────────────────────────────────────────────────────────╮
       │  1️⃣  NEW  S N O W F L A K E                            │
       ╰──────────────────────────────────────────────────────────╯ */
    else if (databasePlatform === "Snowflake") {
      if (!accountId || !warehouse || !database || !schema || !tables.length) {
        await conn.promise().rollback();
        return res.status(400).json({ message: "Missing Snowflake connection info" });
      }

      /* verify config owned by this admin */
      const [[cfg]] = await conn.promise().query(
        `SELECT id FROM snowflake_config
          WHERE admin_id = ? AND account_id = ?`,
        [adminId, accountId]
      );
      if (!cfg) {
        await conn.promise().rollback();
        return res.status(404).json({ message: "Snowflake configuration not found" });
      }

      /* bulk insert table assets */
      const assetRows = tables.map(({ tableName, tableDescription }) => [
        adminId, organisationId, cfg.id, "Snowflake",
        warehouse, database, schema, tableName,
        tableDescription ?? null,
        uuidv4()
      ]);
      const [ins] = await conn.promise().query(
        `INSERT INTO snowflake_table_asset
           (admin_id, org_id, snowflake_config_id, platform,
            warehouse_name, database_name, schema_name,
            table_name, table_description, asset_uuid)
         VALUES ?`,
        [assetRows]
      );
      const firstId = ins.insertId;
      producedAssetIds = assetRows.map((_, i) => firstId + i);
    }

    /* ╭──────────────────────────────────────────────────────────╮
       │  2️⃣  NEW  M y S Q L                                     │
       ╰──────────────────────────────────────────────────────────╯ */
    else if (databasePlatform === "MySQL") {
      const tblArr =
        Array.isArray(mysqlTables) && mysqlTables.length
          ? mysqlTables
          : [];

      if (!mysqlConfigId || !mysqlDatabase || !tblArr.length) {
        await conn.promise().rollback();
        return res.status(400).json({ message: "Missing MySQL connection info" });
      }

      /* verify config */
      const [[cfg]] = await conn.promise().query(
        `SELECT id FROM mysql_config
          WHERE admin_id = ? AND id = ?`,
        [adminId, mysqlConfigId]
      );
      if (!cfg) {
        await conn.promise().rollback();
        return res.status(404).json({ message: "MySQL configuration not found" });
      }

      /* bulk insert */
      const assetRows = tblArr.map(({ tableName, tableDescription }) => [
        adminId, organisationId, mysqlConfigId, "MySQL",
        mysqlDatabase, tableName, tableDescription ?? null, uuidv4()
      ]);
      const [ins] = await conn.promise().query(
        `INSERT INTO mysql_table_asset
           (admin_id, org_id, mysql_config_id, platform,
            database_name, table_name, table_description, asset_uuid)
         VALUES ?`,
        [assetRows]
      );
      const firstId = ins.insertId;
      producedAssetIds = assetRows.map((_, i) => firstId + i);
    }

    /* ╭──────────────────────────────────────────────────────────╮
       │  3️⃣  NEW  E X C E L                                      │
       ╰──────────────────────────────────────────────────────────╯ */
    else if (databasePlatform === "Excel") {
      const file = req.file;
      if (!file) {
        await conn.promise().rollback();
        return res.status(400).json({ message: "No Excel file uploaded" });
      }

      try {
        const buf = fs.readFileSync(file.path);
        const s3Key = `excel-${file.originalname}-${uuidv4()}`;
        const assetUuid = uuidv4();

        await s3Client.send(
          new PutObjectCommand({
            Bucket: process.env.S3_BUCKET,
            Key: s3Key,
            Body: buf
          })
        );
        await unlink(file.path).catch(() => { });

        const [ins] = await conn.promise().query(
          `INSERT INTO excel_table_asset
             (admin_id, org_id, asset_uuid, s3_key,
              platform, table_name, created_at)
           VALUES (?,?,?,?,?,?,NOW())`,
          [
            adminId, organisationId, assetUuid, s3Key,
            "Excel", file.originalname
          ]
        );
        producedAssetIds = [ins.insertId];
      } catch (ex) {
        await conn.promise().rollback();
        if (file && fs.existsSync(file.path)) await unlink(file.path).catch(() => { });
        console.error("Excel upload error:", ex);
        return res.status(500).json({ message: "Internal Server Error" });
      }
    }

    /* 4️⃣  dashboard_and_asset_info link */
    await conn.promise().query(
      `INSERT INTO dashboard_and_asset_info
         (dashboard_info_id, asset_id, platform,
          query_prompt, summary_prompt, graph_prompt, is_ai_enabled)
       VALUES (?,?,?,?,?,?,?)`,
      [
        dashboardInfoId,
        JSON.stringify(producedAssetIds),
        databasePlatform,
        queryPrompt ?? null,
        summaryPrompt ?? null,
        graphPrompt ?? null,
        aiFlag
      ]
    );

    await conn.promise().commit();
    res.status(201).json({ message: "saved", insertId: dashboardInfoId });
  } catch (err) {
    console.error("savePowerbiDashboardDetailsWithSingleRole:", err);
    await conn.promise().rollback();
    res.status(500).send("Internal Server Error");
  } finally {
    connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(conn);
  }
};


exports.savePowerbiDashboardDetailsWithDynamicRole = async (req, res) => {
  const body = JSON.parse(req.body.jsonData || "{}");

  const {
    dashboardName,
    reportId,
    workspaceId,

    databasePlatform = "Snowflake",

    /* Snowflake */
    accountId, warehouse, database, schema, tables = [],

    /* MySQL */
    mysqlConfigId, mysqlDatabase, mysqlTables = [],

    /* asset fast-path */
    assetIds = [],

    queryPrompt, summaryPrompt, graphPrompt,
    ai_is_enabled = 0
  } = body;

  const aiFlag = Number(ai_is_enabled ?? 0);
  const adminId = req.body.userDetails.adminId;
  const orgId = req.body.userDetails.organisationId;

  /* Excel file (for role-mapping)  ─ unchanged parsing  */
  let successCount = 0, failCount = 0, sheetJson = [];
  if (req.file) {
    const wb = XLSX.readFile(req.file.path);
    sheetJson = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]]);
    if (!sheetJson.length || (!sheetJson[0].Roles && !sheetJson[0].Email)) {
      await unlink(req.file.path).catch(() => { });
      return res.status(400).json({ message: "excel sheet has no data" });
    }
  }

  const conn =
    connectionProvider.mysqlConnectionStringProvider.getMysqlConnection();

  try {
    /* dup-check */
    const [dup] = await conn.promise().query(
      `SELECT 1 FROM dashboard_info
        WHERE dashboard_embed_id = ? AND org_id = ?`,
      [reportId, orgId]
    );
    if (dup.length) {
      if (req.file) await unlink(req.file.path).catch(() => { });
      return res.status(409).json({ message: "Dashboard already exixts" });
    }

    await conn.promise().beginTransaction();

    /* 1️⃣  dashboard_info (trusted_attribute = 1, platform_flag 1) */
    const [infoRes] = await conn.promise().query(
      `INSERT INTO dashboard_info
         (dashboard_name, dashboard_embed_id, org_id, admin_id,
          trusted_attribute, workspace_id, dashboard_platform_flag)
       VALUES (?,?,?,?,?,?,?)`,
      [
        dashboardName, reportId, orgId, adminId,
        1, workspaceId, 1
      ]
    );
    const dashboardInfoId = infoRes.insertId;

    /* 2️⃣  trusted_attribute_info → email column always */
    const filterJSON = JSON.stringify([
      { column: "Email", operator: "IN", values: ["*"] }
    ]);
    await conn.promise().query(
      `INSERT INTO trusted_attribute_info
         (dashboard_info_id, filter_info)
       VALUES (?,?)`,
      [dashboardInfoId, filterJSON]
    );

    /* ╭──────────────────────────────────────────────────────────╮
       │  FAST-PATH  – no AI and no DB payload                   │
       ╰──────────────────────────────────────────────────────────╯ */
    if (
      aiFlag === 0 &&
      !databasePlatform &&
      !Array.isArray(assetIds) &&
      !req.file
    ) {
      await conn.promise().commit();
      return res.status(201).json({ message: "saved", insertId: dashboardInfoId });
    }

    /* holder for produced IDs */
    let producedAssetIds = [];

    /* 0️⃣  existing assets */
    if (Array.isArray(assetIds) && assetIds.length) {
      producedAssetIds = assetIds;
    }

    /* 1️⃣  Snowflake */
    else if (databasePlatform === "Snowflake") {
      if (!accountId || !warehouse || !database || !schema || !tables.length) {
        await conn.promise().rollback();
        if (req.file) await unlink(req.file.path).catch(() => { });
        return res.status(400).json({ message: "Missing Snowflake connection info" });
      }
      const [[cfg]] = await conn.promise().query(
        `SELECT id FROM snowflake_config
          WHERE admin_id = ? AND account_id = ?`,
        [adminId, accountId]
      );
      if (!cfg) {
        await conn.promise().rollback();
        if (req.file) await unlink(req.file.path).catch(() => { });
        return res.status(404).json({ message: "Snowflake configuration not found" });
      }

      const assetRows = tables.map(({ tableName, tableDescription }) => [
        adminId, orgId, cfg.id, "Snowflake",
        warehouse, database, schema, tableName,
        tableDescription ?? null,
        uuidv4()
      ]);
      const [ins] = await conn.promise().query(
        `INSERT INTO snowflake_table_asset
           (admin_id, org_id, snowflake_config_id, platform,
            warehouse_name, database_name, schema_name,
            table_name, table_description, asset_uuid)
         VALUES ?`,
        [assetRows]
      );
      const first = ins.insertId;
      producedAssetIds = assetRows.map((_, i) => first + i);
    }

    /* 2️⃣  MySQL */
    else if (databasePlatform === "MySQL") {
      const tblArr =
        Array.isArray(mysqlTables) && mysqlTables.length
          ? mysqlTables
          : [];

      if (!mysqlConfigId || !mysqlDatabase || !tblArr.length) {
        await conn.promise().rollback();
        if (req.file) await unlink(req.file.path).catch(() => { });
        return res.status(400).json({ message: "Missing MySQL connection info" });
      }

      const [[cfg]] = await conn.promise().query(
        `SELECT id FROM mysql_config
          WHERE admin_id = ? AND id = ?`,
        [adminId, mysqlConfigId]
      );
      if (!cfg) {
        await conn.promise().rollback();
        if (req.file) await unlink(req.file.path).catch(() => { });
        return res.status(404).json({ message: "MySQL configuration not found" });
      }

      const assetRows = tblArr.map(({ tableName, tableDescription }) => [
        adminId, orgId, mysqlConfigId, "MySQL",
        mysqlDatabase, tableName, tableDescription ?? null, uuidv4()
      ]);
      const [ins] = await conn.promise().query(
        `INSERT INTO mysql_table_asset
           (admin_id, org_id, mysql_config_id, platform,
            database_name, table_name, table_description, asset_uuid)
         VALUES ?`,
        [assetRows]
      );
      const first = ins.insertId;
      producedAssetIds = assetRows.map((_, i) => first + i);
    }

    /* 3️⃣  Excel  (for role-mapping, same upload) */
    else if (databasePlatform === "Excel") {
      const file = req.file;
      if (!file) {
        await conn.promise().rollback();
        return res.status(400).json({ message: "No Excel file uploaded" });
      }
      try {
        const buf = fs.readFileSync(file.path);
        const s3Key = `excel-${file.originalname}-${uuidv4()}`;
        const uuid = uuidv4();

        await s3Client.send(
          new PutObjectCommand({
            Bucket: process.env.S3_BUCKET,
            Key: s3Key,
            Body: buf
          })
        );
        await unlink(file.path).catch(() => { });

        const [ins] = await conn.promise().query(
          `INSERT INTO excel_table_asset
             (admin_id, org_id, asset_uuid, s3_key,
              platform, table_name, created_at)
           VALUES (?,?,?,?,?,?,NOW())`,
          [adminId, orgId, uuid, s3Key, "Excel", file.originalname]
        );
        producedAssetIds = [ins.insertId];
      } catch (ex) {
        await conn.promise().rollback();
        if (file && fs.existsSync(file.path)) await unlink(file.path).catch(() => { });
        console.error("Excel branch error:", ex);
        return res.status(500).json({ message: "Internal Server Error" });
      }
    }

    /* 4️⃣  dashboard ↔ asset link */
    await conn.promise().query(
      `INSERT INTO dashboard_and_asset_info
         (dashboard_info_id, asset_id, platform,
          query_prompt, summary_prompt, graph_prompt, is_ai_enabled)
       VALUES (?,?,?,?,?,?,?)`,
      [
        dashboardInfoId,
        JSON.stringify(producedAssetIds),
        databasePlatform,
        queryPrompt ?? null,
        summaryPrompt ?? null,
        graphPrompt ?? null,
        aiFlag
      ]
    );

    /* 5️⃣  insert role mappings (if provided) */
    if (sheetJson.length) {
      const rows = sheetJson.map(r => [dashboardInfoId, r.Email, r.Roles]);
      await conn.promise().query(
        `INSERT INTO powerbi_dashboards_user_roles
           (dashboard_id, user_email, roles)
         VALUES ?`,
        [rows]
      );
      successCount = rows.length;
    }

    await conn.promise().commit();
    res.status(201).json({
      message: "saved",
      insertId: dashboardInfoId,
      successCount,
      failCount
    });
  } catch (err) {
    console.error("savePowerbiDashboardDetailsWithDynamicRole:", err);
    await conn.promise().rollback();
    res.status(500).send("Internal Server Error");
  } finally {
    connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(conn);
    if (req.file) await unlink(req.file.path).catch(() => { });
  }
};


// exports.editPowerbiDashboard = async (req, res) => {
//   const dashboardId = req.params.dashboardId;
//   const {
//     powerbiDashboardName, reportId, workspaceId, dashboardRole,

//     databasePlatform = "Snowflake",

//     accountId, warehouse, database, schema, table,
//     mysqlConfigId, mysqlDatabase, mysqlTable,

//     queryPrompt, summaryPrompt, graphPrompt,

//     userDetails: { adminId, organisationId }
//   } = req.body;

//   const conn =
//     connectionProvider.mysqlConnectionStringProvider.getMysqlConnection();

//   try {
//     /* dup-check */
//     const [dup] = await conn.promise().query(
//       `SELECT 1 FROM dashboard_info
//         WHERE dashboard_embed_id = ? AND org_id = ? AND id <> ?`,
//       [reportId, organisationId, dashboardId]
//     );
//     if (dup.length)
//       return res.status(409).json({ message: "Dashboard already exists" });

//     await conn.promise().beginTransaction();

//     /* 1. update info */
//     await conn.promise().query(
//       `UPDATE dashboard_info
//           SET dashboard_name   = ?,
//               dashboard_embed_id = ?,
//               workspace_id     = ?,
//               single_role      = ?
//         WHERE id = ?`,
//       [powerbiDashboardName, reportId, workspaceId, dashboardRole, dashboardId]
//     );

//     /* 2. link */
//     const [link] = await conn.promise().query(
//       `SELECT asset_id, platform
//          FROM dashboard_and_asset_info
//         WHERE dashboard_info_id = ?`,
//       [dashboardId]
//     );
//     let assetId = link[0]?.asset_id || null;
//     let currentPlat = link[0]?.platform || null;

//     const replaceAsset = async (newId, newPlat) => {
//       if (assetId) {
//         if (currentPlat === "Snowflake")
//           await conn.promise().query(`DELETE FROM snowflake_table_asset WHERE id = ?`, [assetId]);
//         else if (currentPlat === "MySQL")
//           await conn.promise().query(`DELETE FROM mysql_table_asset     WHERE id = ?`, [assetId]);
//       }
//       assetId = newId;
//       currentPlat = newPlat;
//       await conn.promise().query(
//         `UPDATE dashboard_and_asset_info
//             SET asset_id = ?, platform = ?
//           WHERE dashboard_info_id = ?`,
//         [assetId, currentPlat, dashboardId]
//       );
//     };

//     /* 3. upsert asset */
//     if (databasePlatform === "Snowflake") {
//       if (!accountId || !warehouse || !database || !schema || !table) {
//         await conn.promise().rollback();
//         return res.status(400).json({ message: "Missing Snowflake connection info" });
//       }

//       if (assetId && currentPlat === "Snowflake") {
//         await conn.promise().query(
//           `UPDATE snowflake_table_asset
//               SET warehouse_name = ?, database_name = ?, schema_name = ?,
//                   table_name     = ?
//             WHERE id = ?`,
//           [warehouse, database, schema, table, assetId]
//         );
//       } else {
//         const [cfg] = await conn.promise().query(
//           `SELECT id FROM snowflake_config
//             WHERE admin_id = ? AND account_id = ?`,
//           [adminId, accountId]
//         );
//         if (!cfg.length) {
//           await conn.promise().rollback();
//           return res.status(404).json({ message: "Snowflake configuration not found" });
//         }
//         const snowflakeConfigId = cfg[0].id;

//         const [assetRes] = await conn.promise().query(
//           `INSERT INTO snowflake_table_asset
//              (admin_id, org_id, snowflake_config_id, platform,
//               warehouse_name, database_name, schema_name, table_name, asset_uuid)
//            VALUES (?,?,?,?,?,?,?,?,?)`,
//           [
//             adminId, organisationId, snowflakeConfigId, "Snowflake",
//             warehouse, database, schema, table, uuidv4()
//           ]
//         );
//         await replaceAsset(assetRes.insertId, "Snowflake");
//       }
//     }

//     else if (databasePlatform === "MySQL") {
//       if (!mysqlConfigId || !mysqlDatabase || !mysqlTable) {
//         await conn.promise().rollback();
//         return res.status(400).json({ message: "Missing MySQL connection info" });
//       }

//       if (assetId && currentPlat === "MySQL") {
//         await conn.promise().query(
//           `UPDATE mysql_table_asset
//               SET mysql_config_id = ?, database_name = ?, table_name = ?
//             WHERE id = ?`,
//           [mysqlConfigId, mysqlDatabase, mysqlTable, assetId]
//         );
//       } else {
//         const [cfg] = await conn.promise().query(
//           `SELECT id FROM mysql_config
//             WHERE admin_id = ? AND id = ?`,
//           [adminId, mysqlConfigId]
//         );
//         if (!cfg.length) {
//           await conn.promise().rollback();
//           return res.status(404).json({ message: "MySQL configuration not found" });
//         }

//         const [assetRes] = await conn.promise().query(
//           `INSERT INTO mysql_table_asset
//              (admin_id, org_id, mysql_config_id, platform,
//               database_name, table_name, asset_uuid)
//            VALUES (?,?,?,?,?,?,?)`,
//           [
//             adminId, organisationId, mysqlConfigId, "MySQL",
//             mysqlDatabase, mysqlTable, uuidv4()
//           ]
//         );
//         await replaceAsset(assetRes.insertId, "MySQL");
//       }
//     }

//     /* 4. prompts */
//     await conn.promise().query(
//       `UPDATE dashboard_and_asset_info
//           SET query_prompt   = ?,
//               summary_prompt = ?,
//               graph_prompt   = ?
//         WHERE dashboard_info_id = ?`,
//       [queryPrompt ?? null, summaryPrompt ?? null, graphPrompt ?? null, dashboardId]
//     );

//     await conn.promise().commit();
//     res.status(200).json({ message: "updated" });
//   } catch (err) {
//     console.error("editPowerbiDashboard:", err);
//     await conn.promise().rollback();
//     res.status(500).send("Internal Server Error");
//   } finally {
//     connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(conn);
//   }
// };


// exports.updatePowerbiDashboardDetailsWithDynamicRole = async (req, res) => {
//   const dashboardId = req.params.dashboardId;
//   const body = JSON.parse(req.body.jsonData);

//   const {
//     /* Power BI */
//     dashboardName,
//     reportId,
//     workspaceId,

//     /* platform selector */
//     databasePlatform = "Snowflake",

//     /* Snowflake fields */
//     accountId,
//     warehouse,
//     database,
//     schema,
//     table,

//     /* MySQL fields */
//     mysqlConfigId,
//     mysqlDatabase,
//     mysqlTable,

//     /* prompts */
//     queryPrompt,
//     summaryPrompt,
//     graphPrompt
//   } = body;

//   /* Excel file (optional) */
//   let sheetJson = [];
//   let successCount = 0;
//   let failCount = 0;
//   if (req.file) {
//     const wb = XLSX.readFile(req.file.path);
//     sheetJson = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]]);
//     if (!sheetJson.length) {
//       await unlink(req.file.path).catch(() => { });
//       return res.status(400).json({ message: "excel sheet has no data" });
//     }
//   }

//   const conn =
//     connectionProvider.mysqlConnectionStringProvider.getMysqlConnection();

//   try {
//     /* duplicate */
//     const [dup] = await conn.promise().query(
//       `SELECT 1
//          FROM dashboard_info
//         WHERE dashboard_embed_id = ?
//           AND org_id            = ?
//           AND id               <> ?`,
//       [reportId, req.body.userDetails.organisationId, dashboardId]
//     );
//     if (dup.length) {
//       if (req.file) await unlink(req.file.path).catch(() => { });
//       return res.status(409).json({ message: "Dashboard already exixts" });
//     }

//     await conn.promise().beginTransaction();

//     /* 1. dashboard_info */
//     await conn.promise().query(
//       `UPDATE dashboard_info
//           SET dashboard_name   = ?,
//               dashboard_embed_id = ?,
//               workspace_id     = ?
//         WHERE id = ?`,
//       [dashboardName, reportId, workspaceId, dashboardId]
//     );

//     /* 2. asset link */
//     const [link] = await conn.promise().query(
//       `SELECT asset_id FROM dashboard_and_asset_info
//         WHERE dashboard_info_id = ?`,
//       [dashboardId]
//     );
//     let assetId = link[0]?.asset_id || null;

//     const replaceAsset = async (newId) => {
//       if (assetId) {
//         await conn.promise().query(
//           `DELETE FROM snowflake_table_asset WHERE id = ?`, [assetId]
//         ).catch(() => { });
//         await conn.promise().query(
//           `DELETE FROM mysql_table_asset WHERE id = ?`, [assetId]
//         ).catch(() => { });
//       }
//       assetId = newId;
//       await conn.promise().query(
//         `UPDATE dashboard_and_asset_info
//             SET asset_id = ?
//           WHERE dashboard_info_id = ?`,
//         [assetId, dashboardId]
//       );
//     };

//     /* 3. upsert asset */
//     if (databasePlatform === "Snowflake") {
//       if (!accountId || !warehouse || !database || !schema || !table) {
//         await conn.promise().rollback();
//         if (req.file) await unlink(req.file.path).catch(() => { });
//         return res.status(400).json({
//           message:
//             "Missing Snowflake account / warehouse / database / schema / table"
//         });
//       }

//       const [isSnow] = assetId
//         ? await conn.promise().query(
//           `SELECT 1 FROM snowflake_table_asset WHERE id = ?`,
//           [assetId]
//         )
//         : [[]];

//       if (isSnow.length) {
//         await conn.promise().query(
//           `UPDATE snowflake_table_asset
//               SET warehouse_name = ?,
//                   database_name  = ?,
//                   schema_name    = ?,
//                   table_name     = ?,
//                   platform       = 'Snowflake'
//             WHERE id = ?`,
//           [warehouse, database, schema, table, assetId]
//         );
//       } else {
//         const [cfg] = await conn.promise().query(
//           `SELECT id
//              FROM snowflake_config
//             WHERE admin_id = ? AND account_id = ?`,
//           [req.body.userDetails.adminId, accountId]
//         );
//         if (!cfg.length) {
//           await conn.promise().rollback();
//           if (req.file) await unlink(req.file.path).catch(() => { });
//           return res
//             .status(404)
//             .json({ message: "Snowflake configuration not found" });
//         }
//         const snowflakeConfigId = cfg[0].id;

//         const [assetRes] = await conn.promise().query(
//           `INSERT INTO snowflake_table_asset
//              (admin_id, org_id, snowflake_config_id, platform,
//               warehouse_name, database_name, schema_name, table_name, asset_uuid)
//            VALUES (?,?,?,?,?,?,?,?,?)`,
//           [
//             req.body.userDetails.adminId,
//             req.body.userDetails.organisationId,
//             snowflakeConfigId,
//             "Snowflake",
//             warehouse,
//             database,
//             schema,
//             table,
//             uuidv4()
//           ]
//         );
//         await replaceAsset(assetRes.insertId);
//       }
//     } else if (databasePlatform === "MySQL") {
//       if (!mysqlConfigId || !mysqlDatabase || !mysqlTable) {
//         await conn.promise().rollback();
//         if (req.file) await unlink(req.file.path).catch(() => { });
//         return res.status(400).json({
//           message: "Missing MySQL config / database / table"
//         });
//       }

//       const [isMy] = assetId
//         ? await conn.promise().query(
//           `SELECT 1 FROM mysql_table_asset WHERE id = ?`,
//           [assetId]
//         )
//         : [[]];

//       if (isMy.length) {
//         await conn.promise().query(
//           `UPDATE mysql_table_asset
//               SET mysql_config_id = ?,
//                   platform        = 'MySQL',
//                   database_name   = ?,
//                   table_name      = ?
//             WHERE id = ?`,
//           [mysqlConfigId, mysqlDatabase, mysqlTable, assetId]
//         );
//       } else {
//         const [cfg] = await conn.promise().query(
//           `SELECT id
//              FROM mysql_config
//             WHERE admin_id = ? AND id = ?`,
//           [req.body.userDetails.adminId, mysqlConfigId]
//         );
//         if (!cfg.length) {
//           await conn.promise().rollback();
//           if (req.file) await unlink(req.file.path).catch(() => { });
//           return res
//             .status(404)
//             .json({ message: "MySQL configuration not found" });
//         }

//         const [assetRes] = await conn.promise().query(
//           `INSERT INTO mysql_table_asset
//              (admin_id, org_id, mysql_config_id, platform,
//               database_name, table_name, asset_uuid)
//            VALUES (?,?,?,?,?,?,?)`,
//           [
//             req.body.userDetails.adminId,
//             req.body.userDetails.organisationId,
//             mysqlConfigId,
//             "MySQL",
//             mysqlDatabase,
//             mysqlTable,
//             uuidv4()
//           ]
//         );
//         await replaceAsset(assetRes.insertId);
//       }
//     }

//     /* 4. prompts */
//     await conn.promise().query(
//       `UPDATE dashboard_and_asset_info
//            SET asset_id = ?, platform = ?
//          WHERE dashboard_info_id = ?`,
//       [assetId, newPlat, dashboardId]
//     );

//     /* 5. re-import roles if file */
//     if (sheetJson.length) {
//       await conn.promise().query(
//         `DELETE FROM powerbi_dashboards_user_roles
//           WHERE dashboard_id = ?`,
//         [dashboardId]
//       );

//       const insertRows = sheetJson.map((row) => [
//         dashboardId,
//         row.Email,
//         row.Roles
//       ]);
//       await conn.promise().query(
//         `INSERT INTO powerbi_dashboards_user_roles
//            (dashboard_id, user_email, roles)
//          VALUES ?`,
//         [insertRows]
//       );
//       successCount = insertRows.length;
//     }

//     await conn.promise().commit();
//     res.status(200).json({
//       message: "Dashboard Updated Successfully",
//       successCount,
//       failCount
//     });
//   } catch (err) {
//     console.error("updatePowerbiDashboardDetailsWithDynamicRole:", err);
//     await conn.promise().rollback();
//     res.status(500).send("Internal Server Error");
//   } finally {
//     connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(conn);
//     if (req.file) await unlink(req.file.path).catch(() => { });
//   }
// };

exports.editPowerbiDashboard = async (req, res) => {
  const dashboardId = req.params.dashboardId;

  /* ── unpack body ────────────────────────────────────────────── */
  const {
    /* basics */
    powerbiDashboardName,
    reportId,
    workspaceId,
    dashboardRole,

    /* AI */
    ai_is_enabled = 0,

    /* data-source selector */
    databasePlatform = "",   // '' when user kept old platform
    assetIds = [],                // fast-path from UI

    /* Snowflake */
    accountId,
    warehouse,
    database,
    schema,
    tables = [],

    /* MySQL */
    mysqlConfigId,
    mysqlDatabase,
    mysqlTables = [],

    /* prompts */
    queryPrompt,
    summaryPrompt,
    graphPrompt,

    userDetails: { adminId, organisationId }
  } = req.body;

  const aiFlag = Number(ai_is_enabled ?? 0);

  /* helper – safe JSON parse */
  const safeParse = (x) => {
    try { return Array.isArray(x) ? x : JSON.parse(x); } catch { return []; }
  };

  const conn =
    connectionProvider.mysqlConnectionStringProvider.getMysqlConnection();

  try {
    /* ── duplicate embed-ID check ─────────────────────────────── */
    const [dup] = await conn.promise().query(
      `SELECT 1
         FROM dashboard_info
        WHERE dashboard_embed_id = ?
          AND org_id            = ?
          AND id               <> ?`,
      [reportId, organisationId, dashboardId]
    );
    if (dup.length)
      return res.status(409).json({ message: "Dashboard already exists" });

    await conn.promise().beginTransaction();

    /* ── 1. update dashboard_info basics ──────────────────────── */
    await conn.promise().query(
      `UPDATE dashboard_info
          SET dashboard_name     = ? ,
              dashboard_embed_id = ? ,
              workspace_id       = ? ,
              single_role        = ?
        WHERE id = ?`,
      [
        powerbiDashboardName,
        reportId,
        workspaceId,
        dashboardRole,
        dashboardId
      ]
    );

    /* ── 2. fetch link row + current asset list ──────────────── */
    const [linkRows] = await conn.promise().query(
      `SELECT id, asset_id, platform, is_ai_enabled
         FROM dashboard_and_asset_info
        WHERE dashboard_info_id = ?`,
      [dashboardId]
    );
    const linkRowId = linkRows[0]?.id ?? null;
    const oldPlat = linkRows[0]?.platform ?? null;
    const oldAssetArr = safeParse(linkRows[0]?.asset_id) || [];

    /* ── 3. AI toggle OFF → only flip flag & exit ─────────────── */
    if (aiFlag === 0) {
      if (linkRowId) {
        await conn.promise().query(
          `UPDATE dashboard_and_asset_info
              SET is_ai_enabled = 0
            WHERE id = ?`,
          [linkRowId]
        );
      }
      await conn.promise().commit();
      return res.status(200).json({ message: "updated" });
    }

    /* 🆕 holder for final asset list */
    let newAssetArr = [];

    /* ╭────────────────────────────────────────────────────────╮
       │  0️⃣  “existing assets” fast-path                     │
       ╰────────────────────────────────────────────────────────╯ */
    if (Array.isArray(assetIds) && assetIds.length) {
      newAssetArr = assetIds;
    }

    /* ╭────────────────────────────────────────────────────────╮
       │  1️⃣  S N O W F L A K E                               │
       ╰────────────────────────────────────────────────────────╯ */
    else if (databasePlatform === "Snowflake") {
      const tblArr = Array.isArray(tables) && tables.length
        ? tables
        : [];

      if (!accountId || !warehouse || !database || !schema || !tblArr.length) {
        await conn.promise().rollback();
        return res.status(400).json({
          message: "Missing Snowflake account / warehouse / database / schema / table"
        });
      }

      /* verify config */
      const [[cfg]] = await conn.promise().query(
        `SELECT id FROM snowflake_config
          WHERE admin_id = ? AND account_id = ?`,
        [adminId, accountId]
      );
      if (!cfg) {
        await conn.promise().rollback();
        return res.status(404).json({ message: "Snowflake configuration not found" });
      }
      const snowflakeConfigId = cfg.id;

      /* fetch existing asset rows */
      const [existRows] = oldAssetArr.length
        ? await conn.promise().query(
          `SELECT id, table_name
             FROM snowflake_table_asset
            WHERE id IN (?)`,
          [oldAssetArr]
        )
        : [[]];
      const existMap = new Map(existRows.map(r => [r.table_name, r]));

      for (const t of tblArr) {
        const existing = existMap.get(t.tableName);
        if (existing) {
          /* UPDATE */
          await conn.promise().query(
            `UPDATE snowflake_table_asset
                SET snowflake_config_id = ? ,
                    warehouse_name      = ? ,
                    database_name       = ? ,
                    schema_name         = ? ,
                    table_description   = ?
              WHERE id = ?`,
            [
              snowflakeConfigId,
              warehouse,
              database,
              schema,
              t.tableDescription || "",
              existing.id
            ]
          );
          newAssetArr.push(existing.id);
          existMap.delete(t.tableName);
        } else {
          /* INSERT */
          const [ins] = await conn.promise().query(
            `INSERT INTO snowflake_table_asset
               (admin_id, org_id, snowflake_config_id, platform,
                warehouse_name, database_name, schema_name,
                table_name, table_description, asset_uuid)
             VALUES (?,?,?,?,?,?,?,?,?,?)`,
            [
              adminId,
              organisationId,
              snowflakeConfigId,
              "Snowflake",
              warehouse,
              database,
              schema,
              t.tableName,
              t.tableDescription || "",
              uuidv4()
            ]
          );
          newAssetArr.push(ins.insertId);
        }
      }

      /* delete removed tables */
      const toDel = Array.from(existMap.values()).map(r => r.id);
      if (toDel.length)
        await conn.promise().query(`DELETE FROM snowflake_table_asset WHERE id IN (?)`, [toDel]);
    }

    /* ╭────────────────────────────────────────────────────────╮
       │  2️⃣  M y S Q L                                        │
       ╰────────────────────────────────────────────────────────╯ */
    else if (databasePlatform === "MySQL") {
      const tblArr =
        Array.isArray(mysqlTables) && mysqlTables.length
          ? mysqlTables
          : [];

      if (!mysqlConfigId || !mysqlDatabase || !tblArr.length) {
        await conn.promise().rollback();
        return res.status(400).json({ message: "Missing MySQL connection info" });
      }

      /* verify config */
      const [[cfg]] = await conn.promise().query(
        `SELECT id FROM mysql_config
          WHERE admin_id = ? AND id = ?`,
        [adminId, mysqlConfigId]
      );
      if (!cfg) {
        await conn.promise().rollback();
        return res.status(404).json({ message: "MySQL configuration not found" });
      }

      /* fetch existing */
      const [existRows] = oldAssetArr.length
        ? await conn.promise().query(
          `SELECT id, table_name
             FROM mysql_table_asset
            WHERE id IN (?)`,
          [oldAssetArr]
        )
        : [[]];
      const existMap = new Map(existRows.map(r => [r.table_name, r]));

      for (const t of tblArr) {
        const existing = existMap.get(t.tableName);
        if (existing) {
          await conn.promise().query(
            `UPDATE mysql_table_asset
                SET mysql_config_id  = ? ,
                    database_name    = ? ,
                    table_description= ? ,
                    platform         = 'MySQL'
              WHERE id = ?`,
            [mysqlConfigId, mysqlDatabase, t.tableDescription || "", existing.id]
          );
          newAssetArr.push(existing.id);
          existMap.delete(t.tableName);
        } else {
          const [ins] = await conn.promise().query(
            `INSERT INTO mysql_table_asset
               (admin_id, org_id, mysql_config_id, platform,
                database_name, table_name, table_description, asset_uuid)
             VALUES (?,?,?,?,?,?,?,?)`,
            [
              adminId,
              organisationId,
              mysqlConfigId,
              "MySQL",
              mysqlDatabase,
              t.tableName,
              t.tableDescription || "",
              uuidv4()
            ]
          );
          newAssetArr.push(ins.insertId);
        }
      }

      const toDel = Array.from(existMap.values()).map(r => r.id);
      if (toDel.length)
        await conn.promise().query(`DELETE FROM mysql_table_asset WHERE id IN (?)`, [toDel]);
    }

    /* ╭────────────────────────────────────────────────────────╮
       │  3️⃣  update / insert link row                         │
       ╰────────────────────────────────────────────────────────╯ */
    const assetJson = JSON.stringify(newAssetArr);

    if (linkRowId) {
      await conn.promise().query(
        `UPDATE dashboard_and_asset_info
            SET asset_id       = ? ,
                platform       = ? ,
                query_prompt   = ? ,
                summary_prompt = ? ,
                graph_prompt   = ? ,
                is_ai_enabled  = 1
          WHERE id = ?`,
        [
          assetJson,
          databasePlatform,
          queryPrompt ?? null,
          summaryPrompt ?? null,
          graphPrompt ?? null,
          linkRowId
        ]
      );
    } else {
      await conn.promise().query(
        `INSERT INTO dashboard_and_asset_info
           (dashboard_info_id, asset_id, platform,
            query_prompt, summary_prompt, graph_prompt, is_ai_enabled)
         VALUES (?,?,?,?,?,?,1)`,
        [
          dashboardId,
          assetJson,
          databasePlatform,
          queryPrompt ?? null,
          summaryPrompt ?? null,
          graphPrompt ?? null
        ]
      );
    }

    await conn.promise().commit();
    res.status(200).json({ message: "updated" });
  } catch (err) {
    console.error("editPowerbiDashboard:", err);
    await conn.promise().rollback();
    res.status(500).send("Internal Server Error");
  } finally {
    connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(conn);
  }
};

exports.updatePowerbiDashboardDetailsWithDynamicRole = async (req, res) => {
  const dashboardId = req.params.dashboardId;

  /* excel file (optional role mapping) */
  let sheetJson = [], successCount = 0, failCount = 0;
  if (req.file) {
    const wb = XLSX.readFile(req.file.path);
    sheetJson = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]]);
    if (!sheetJson.length) {
      await unlink(req.file.path).catch(() => { });
      return res.status(400).json({ message: "excel sheet has no data" });
    }
  }

  const body = JSON.parse(req.body.jsonData || "{}");
  const {
    dashboardName,
    reportId,
    workspaceId,

    ai_is_enabled = 1,

    databasePlatform = "",
    assetIds = [],

    /* Snowflake */
    accountId, warehouse, database, schema, tables = [],

    /* MySQL */
    mysqlConfigId, mysqlDatabase, mysqlTables = [],

    queryPrompt, summaryPrompt, graphPrompt
  } = body;

  const aiFlag = Number(ai_is_enabled ?? 0);
  const safeParse = (x) => { try { return Array.isArray(x) ? x : JSON.parse(x); } catch { return []; } };

  const adminId = req.body.userDetails.adminId;
  const orgId = req.body.userDetails.organisationId;

  const conn =
    connectionProvider.mysqlConnectionStringProvider.getMysqlConnection();

  try {
    /* duplicate embedId guard */
    const [dup] = await conn.promise().query(
      `SELECT 1
         FROM dashboard_info
        WHERE dashboard_embed_id = ?
          AND org_id            = ?
          AND id               <> ?`,
      [reportId, orgId, dashboardId]
    );
    if (dup.length) {
      if (req.file) await unlink(req.file.path).catch(() => { });
      return res.status(409).json({ message: "Dashboard already exixts" });
    }

    await conn.promise().beginTransaction();

    /* 1. update dashboard_info basics (TA already =1) */
    await conn.promise().query(
      `UPDATE dashboard_info
          SET dashboard_name     = ? ,
              dashboard_embed_id = ? ,
              workspace_id       = ?
        WHERE id = ?`,
      [dashboardName, reportId, workspaceId, dashboardId]
    );

    /* 2. get current link */
    const [linkRows] = await conn.promise().query(
      `SELECT id, asset_id, platform, is_ai_enabled
         FROM dashboard_and_asset_info
        WHERE dashboard_info_id = ?`,
      [dashboardId]
    );
    const linkRowId = linkRows[0]?.id ?? null;
    const oldAssetArr = safeParse(linkRows[0]?.asset_id) || [];

    /* ── AI OFF branch ───────────────────────────────────────── */
    if (aiFlag === 0) {
      if (linkRowId) {
        await conn.promise().query(
          `UPDATE dashboard_and_asset_info
              SET is_ai_enabled = 0
            WHERE id = ?`,
          [linkRowId]
        );
      }
      /* keep any role-mapping update below */
    }

    /* else update assets/prompts… */
    let newAssetArr = [];

    if (aiFlag === 1) {
      /* 0. existing assets */
      if (Array.isArray(assetIds) && assetIds.length) {
        newAssetArr = assetIds;
      }

      /* 1. Snowflake */
      else if (databasePlatform === "Snowflake") {
        const tblArr = Array.isArray(tables) && tables.length ? tables : [];

        if (!accountId || !warehouse || !database || !schema || !tblArr.length) {
          await conn.promise().rollback();
          if (req.file) await unlink(req.file.path).catch(() => { });
          return res.status(400).json({ message: "Missing Snowflake connection info" });
        }

        const [[cfg]] = await conn.promise().query(
          `SELECT id FROM snowflake_config
            WHERE admin_id = ? AND account_id = ?`,
          [adminId, accountId]
        );
        if (!cfg) {
          await conn.promise().rollback();
          if (req.file) await unlink(req.file.path).catch(() => { });
          return res.status(404).json({ message: "Snowflake configuration not found" });
        }
        const snowflakeConfigId = cfg.id;

        const [existRows] = oldAssetArr.length
          ? await conn.promise().query(
            `SELECT id, table_name
               FROM snowflake_table_asset
              WHERE id IN (?)`,
            [oldAssetArr]
          )
          : [[]];
        const existMap = new Map(existRows.map(r => [r.table_name, r]));

        for (const t of tblArr) {
          const ex = existMap.get(t.tableName);
          if (ex) {
            await conn.promise().query(
              `UPDATE snowflake_table_asset
                  SET snowflake_config_id = ? ,
                      warehouse_name      = ? ,
                      database_name       = ? ,
                      schema_name         = ? ,
                      table_description   = ?
                WHERE id = ?`,
              [
                snowflakeConfigId,
                warehouse,
                database,
                schema,
                t.tableDescription || "",
                ex.id
              ]
            );
            newAssetArr.push(ex.id);
            existMap.delete(t.tableName);
          } else {
            const [ins] = await conn.promise().query(
              `INSERT INTO snowflake_table_asset
                 (admin_id, org_id, snowflake_config_id, platform,
                  warehouse_name, database_name, schema_name,
                  table_name, table_description, asset_uuid)
               VALUES (?,?,?,?,?,?,?,?,?,?)`,
              [
                adminId, orgId,
                snowflakeConfigId, "Snowflake",
                warehouse, database, schema,
                t.tableName, t.tableDescription || "", uuidv4()
              ]
            );
            newAssetArr.push(ins.insertId);
          }
        }
        const del = Array.from(existMap.values()).map(r => r.id);
        if (del.length)
          await conn.promise().query(`DELETE FROM snowflake_table_asset WHERE id IN (?)`, [del]);
      }

      /* 2. MySQL */
      else if (databasePlatform === "MySQL") {
        const tblArr = Array.isArray(mysqlTables) && mysqlTables.length ? mysqlTables : [];

        if (!mysqlConfigId || !mysqlDatabase || !tblArr.length) {
          await conn.promise().rollback();
          if (req.file) await unlink(req.file.path).catch(() => { });
          return res.status(400).json({ message: "Missing MySQL connection info" });
        }

        const [[cfg]] = await conn.promise().query(
          `SELECT id FROM mysql_config
            WHERE admin_id = ? AND id = ?`,
          [adminId, mysqlConfigId]
        );
        if (!cfg) {
          await conn.promise().rollback();
          if (req.file) await unlink(req.file.path).catch(() => { });
          return res.status(404).json({ message: "MySQL configuration not found" });
        }

        const [existRows] = oldAssetArr.length
          ? await conn.promise().query(
            `SELECT id, table_name
               FROM mysql_table_asset
              WHERE id IN (?)`,
            [oldAssetArr]
          )
          : [[]];
        const existMap = new Map(existRows.map(r => [r.table_name, r]));

        for (const t of tblArr) {
          const ex = existMap.get(t.tableName);
          if (ex) {
            await conn.promise().query(
              `UPDATE mysql_table_asset
                  SET mysql_config_id  = ? ,
                      database_name    = ? ,
                      table_description= ? ,
                      platform         = 'MySQL'
                WHERE id = ?`,
              [mysqlConfigId, mysqlDatabase, t.tableDescription || "", ex.id]
            );
            newAssetArr.push(ex.id);
            existMap.delete(t.tableName);
          } else {
            const [ins] = await conn.promise().query(
              `INSERT INTO mysql_table_asset
                 (admin_id, org_id, mysql_config_id, platform,
                  database_name, table_name, table_description, asset_uuid)
               VALUES (?,?,?,?,?,?,?,?)`,
              [
                adminId, orgId, mysqlConfigId, "MySQL",
                mysqlDatabase, t.tableName, t.tableDescription || "", uuidv4()
              ]
            );
            newAssetArr.push(ins.insertId);
          }
        }
        const del = Array.from(existMap.values()).map(r => r.id);
        if (del.length)
          await conn.promise().query(`DELETE FROM mysql_table_asset WHERE id IN (?)`, [del]);
      }

      /* 3. link-row upsert */
      const assetJSON = JSON.stringify(newAssetArr);

      if (linkRowId) {
        await conn.promise().query(
          `UPDATE dashboard_and_asset_info
              SET asset_id       = ? ,
                  platform       = ? ,
                  query_prompt   = ? ,
                  summary_prompt = ? ,
                  graph_prompt   = ? ,
                  is_ai_enabled  = 1
            WHERE id = ?`,
          [
            assetJSON,
            databasePlatform,
            queryPrompt ?? null,
            summaryPrompt ?? null,
            graphPrompt ?? null,
            linkRowId
          ]
        );
      } else {
        await conn.promise().query(
          `INSERT INTO dashboard_and_asset_info
             (dashboard_info_id, asset_id, platform,
              query_prompt, summary_prompt, graph_prompt, is_ai_enabled)
           VALUES (?,?,?,?,?,?,1)`,
          [
            dashboardId,
            assetJSON,
            databasePlatform,
            queryPrompt ?? null,
            summaryPrompt ?? null,
            graphPrompt ?? null
          ]
        );
      }
    }

    /* 4. role mapping re-import (if file supplied) */
    if (sheetJson.length) {
      await conn.promise().query(
        `DELETE FROM powerbi_dashboards_user_roles
          WHERE dashboard_id = ?`,
        [dashboardId]
      );
      const rows = sheetJson.map(r => [dashboardId, r.Email, r.Roles]);
      await conn.promise().query(
        `INSERT INTO powerbi_dashboards_user_roles
           (dashboard_id, user_email, roles)
         VALUES ?`,
        [rows]
      );
      successCount = rows.length;
    }

    await conn.promise().commit();
    res.status(200).json({
      message: "Dashboard Updated Successfully",
      successCount,
      failCount
    });
  } catch (err) {
    console.error("updatePowerbiDashboardDetailsWithDynamicRole:", err);
    await conn.promise().rollback();
    res.status(500).send("Internal Server Error");
  } finally {
    connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(conn);
    if (req.file) await unlink(req.file.path).catch(() => { });
  }
};



///////////////////////////////////////////////////////////////////////////////////////////////
//// ==================== Save / Update Dashboards for Tableau =============//////
///////////////////////////////////////////////////////////////////////////////////////////////


exports.saveTableauDashboardDetails = async function (req, res) {
  const conn =
    connectionProvider.mysqlConnectionStringProvider.getMysqlConnection();

  try {
    /* ─── duplicate check ─────────────────────────────────────────────── */
    const [dup] = await conn
      .promise()
      .query(
        `SELECT 1 FROM dashboard_info WHERE dashboard_embed_id = ? AND org_id = ?`,
        [req.body.dashboardEmbedLink, req.body.userDetails.organisationId]
      );

    if (dup.length)
      return res
        .status(200)
        .json({ message: "Dashboard already exixts" /* keep typo */ });

    await conn.promise().beginTransaction();

    /* default to 0 when FE sends nothing */
    const aiFlag = Number(req.body.ai_is_enabled ?? 0);

    /* ─── insert dashboard_info (platform_flag 2) ─────────────────────── */
    const [infoRes] = await conn.promise().query(
      `INSERT INTO dashboard_info
         (dashboard_name, dashboard_embed_id, org_id, admin_id,
          trusted_attribute, dashboard_platform_flag)
       VALUES (?,?,?,?,?,?)`,
      [
        req.body.dashboardName,
        req.body.dashboardEmbedLink,
        req.body.userDetails.organisationId,
        req.body.userDetails.adminId,
        0,
        2 /* Tableau */
      ]
    );
    const dashId = infoRes.insertId;

    /* ╭──────────────────────────────────────────────────────────╮
       │  FAST-PATH  – nothing AI, no DB payload => commit & done │
       ╰──────────────────────────────────────────────────────────╯ */
    if (
      aiFlag === 0 &&
      !req.body.databasePlatform &&
      !Array.isArray(req.body.assetIds)
    ) {
      await conn.promise().commit();
      return res.status(201).json({ message: "saved", insertId: dashId });
    }

    /* ╭──────────────────────────────────────────────────────────╮
       │  0️⃣  EXISTING ASSETS (Snowflake/MySQL/Excel)            │
       ╰──────────────────────────────────────────────────────────╯ */
    if (Array.isArray(req.body.assetIds) && req.body.assetIds.length) {
      const assetJSON = JSON.stringify(req.body.assetIds);

      await conn.promise().query(
        `INSERT INTO dashboard_and_asset_info
           (dashboard_info_id, asset_id, platform,
            query_prompt, summary_prompt, graph_prompt, is_ai_enabled)
         VALUES (?,?,?,?,?,?,?)`,
        [
          dashId,
          assetJSON,
          req.body.databasePlatform || null,
          req.body.queryPrompt ?? null,
          req.body.summaryPrompt ?? null,
          req.body.graphPrompt ?? null,
          aiFlag
        ]
      );

      await conn.promise().commit();
      return res.status(201).json({ message: "saved", insertId: dashId });
    }

    /* ╭──────────────────────────────────────────────────────────╮
       │  1️⃣  NEW  SNOWFLAKE                                     │
       ╰──────────────────────────────────────────────────────────╯ */
    if (req.body.databasePlatform === "Snowflake") {
      const { accountId, warehouse, database, schema, tables = [] } = req.body;

      if (!accountId || !warehouse || !database || !schema || !tables.length)
        throw { status: 400, msg: "Missing Snowflake account / WH / DB / schema / table" };

      /* verify config */
      const [[cfg]] = await conn.promise().query(
        `SELECT id FROM snowflake_config
          WHERE admin_id = ? AND account_id = ?`,
        [req.body.userDetails.adminId, accountId]
      );
      if (!cfg) throw { status: 404, msg: "Snowflake configuration not found" };

      /* create asset rows */
      const assetRows = tables.map(({ tableName, tableDescription }) => [
        req.body.userDetails.adminId,
        req.body.userDetails.organisationId,
        cfg.id,
        "Snowflake",
        warehouse,
        database,
        schema,
        tableName,
        tableDescription ?? null,
        uuidv4()
      ]);
      const [assetRes] = await conn
        .promise()
        .query(
          `INSERT INTO snowflake_table_asset
             (admin_id, org_id, snowflake_config_id, platform,
              warehouse_name, database_name, schema_name,
              table_name, table_description, asset_uuid)
           VALUES ?`,
          [assetRows]
        );
      /* collect inserted IDs */
      const first = assetRes.insertId;
      const ids = assetRows.map((_, i) => first + i);
      const assetJSON = JSON.stringify(ids);

      await conn.promise().query(
        `INSERT INTO dashboard_and_asset_info
           (dashboard_info_id, asset_id, platform,
            query_prompt, summary_prompt, graph_prompt, is_ai_enabled)
         VALUES (?,?,?,?,?,?,?)`,
        [
          dashId,
          assetJSON,
          "Snowflake",
          req.body.queryPrompt ?? null,
          req.body.summaryPrompt ?? null,
          req.body.graphPrompt ?? null,
          aiFlag
        ]
      );
    }

    /* ╭──────────────────────────────────────────────────────────╮
       │  2️⃣  NEW  MySQL                                         │
       ╰──────────────────────────────────────────────────────────╯ */
    else if (req.body.databasePlatform === "MySQL") {
      const { mysqlConfigId, mysqlDatabase, tables = [] } = req.body;

      if (!mysqlConfigId && mysqlConfigId !== 0)
        throw { status: 400, msg: "Missing MySQL config ID" };
      if (!mysqlDatabase)
        throw { status: 400, msg: "Missing MySQL database" };
      if (!tables.length)
        throw { status: 400, msg: "Missing MySQL tables" };

      /* verify config */
      const [[cfg]] = await conn.promise().query(
        `SELECT id FROM mysql_config
          WHERE admin_id = ? AND id = ?`,
        [req.body.userDetails.adminId, mysqlConfigId]
      );
      if (!cfg) throw { status: 404, msg: "MySQL configuration not found" };

      const assetRows = tables.map(({ tableName, tableDescription }) => [
        req.body.userDetails.adminId,
        req.body.userDetails.organisationId,
        mysqlConfigId,
        "MySQL",
        mysqlDatabase,
        tableName,
        tableDescription ?? null,
        uuidv4()
      ]);
      const [assetRes] = await conn.promise().query(
        `INSERT INTO mysql_table_asset
           (admin_id, org_id, mysql_config_id, platform,
            database_name, table_name, table_description, asset_uuid)
         VALUES ?`,
        [assetRows]
      );
      const first = assetRes.insertId;
      const ids = assetRows.map((_, i) => first + i);
      const assetJSON = JSON.stringify(ids);

      await conn.promise().query(
        `INSERT INTO dashboard_and_asset_info
           (dashboard_info_id, asset_id, platform,
            query_prompt, summary_prompt, graph_prompt, is_ai_enabled)
         VALUES (?,?,?,?,?,?,?)`,
        [
          dashId,
          assetJSON,
          "MySQL",
          req.body.queryPrompt ?? null,
          req.body.summaryPrompt ?? null,
          req.body.graphPrompt ?? null,
          aiFlag
        ]
      );
    }

    /* ╭──────────────────────────────────────────────────────────╮
       │  3️⃣  NEW  EXCEL  (Documents)                            │
       ╰──────────────────────────────────────────────────────────╯ */
    else if (req.body.databasePlatform === "Excel") {
      const file = req.file;
      if (!file) throw { status: 400, msg: "No Excel file uploaded" };

      const buf = fs.readFileSync(file.path);
      const s3Key = `excel-${file.originalname}-${uuidv4()}`;

      await s3Client.send(
        new PutObjectCommand({
          Bucket: process.env.S3_BUCKET,
          Key: s3Key,
          Body: buf
        })
      );
      await unlink(file.path).catch(() => { });

      const [assetRes] = await conn.promise().query(
        `INSERT INTO excel_table_asset
           (admin_id, org_id, asset_uuid, s3_key,
            platform, table_name, created_at)
         VALUES (?,?,?,?,?,?,NOW())`,
        [
          req.body.userDetails.adminId,
          req.body.userDetails.organisationId,
          uuidv4(),
          s3Key,
          "Excel",
          file.originalname
        ]
      );
      const assetJSON = JSON.stringify([assetRes.insertId]);

      await conn.promise().query(
        `INSERT INTO dashboard_and_asset_info
           (dashboard_info_id, asset_id, platform,
            query_prompt, summary_prompt, graph_prompt, is_ai_enabled)
         VALUES (?,?,?,?,?,?,?)`,
        [
          dashId,
          assetJSON,
          "Excel",
          req.body.queryPrompt ?? null,
          req.body.summaryPrompt ?? null,
          req.body.graphPrompt ?? null,
          aiFlag
        ]
      );
    }

    /* ─── commit & respond ──────────────────────────────────────────── */
    await conn.promise().commit();
    res.status(201).json({ message: "saved", insertId: dashId });
  } catch (e) {
    await conn.promise().rollback();
    const status = e.status || 500;
    res.status(status).json({ message: e.msg || "Internal Server Error" });
    console.error("saveTableauDashboardDetails:", e);
  } finally {
    connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(conn);
  }
};


exports.saveTableauDashboardDetailsWithAttributes = async function (req, res) {
  const conn =
    connectionProvider.mysqlConnectionStringProvider.getMysqlConnection();

  try {
    /* duplication check */
    const [dup] = await conn
      .promise()
      .query(
        `SELECT 1 FROM dashboard_info WHERE dashboard_embed_id = ? AND org_id = ?`,
        [req.body.dashboardEmbedLink, req.body.userDetails.organisationId]
      );
    if (dup.length)
      return res
        .status(200)
        .json({ message: "Dashboard already exists" });

    await conn.promise().beginTransaction();

    const aiFlag = Number(req.body.ai_is_enabled ?? 0);

    /* dashboard_info row (trusted_attribute = 1) */
    const [infoRes] = await conn.promise().query(
      `INSERT INTO dashboard_info
         (dashboard_name, dashboard_embed_id, org_id, admin_id,
          trusted_attribute, dashboard_platform_flag)
       VALUES (?,?,?,?,?,?)`,
      [
        req.body.dashboardName,
        req.body.dashboardEmbedLink,
        req.body.userDetails.organisationId,
        req.body.userDetails.adminId,
        1,
        2
      ]
    );
    const dashId = infoRes.insertId;

    /* trusted_attribute_info */
    await conn.promise().query(
      `INSERT INTO trusted_attribute_info (dashboard_info_id, filter_info)
       VALUES (?,?)`,
      [
        dashId,
        JSON.stringify([
          {
            column: req.body.trustedAttributeColumnName,
            operator: "IN",
            values: [String(req.body.trustedAttributeValue).toLowerCase()]
          }
        ])
      ]
    );

    /* ╭──────────────────────────────────────────────────────────╮
      │  FAST-PATH  – nothing AI, no DB payload => commit & done │
      ╰──────────────────────────────────────────────────────────╯ */
    if (
      aiFlag === 0 &&
      !req.body.databasePlatform &&
      !Array.isArray(req.body.assetIds)
    ) {
      await conn.promise().commit();
      return res.status(201).json({ message: "saved", insertId: dashId });
    }

    /* ╭──────────────────────────────────────────────────────────╮
       │  0️⃣  EXISTING ASSETS (Snowflake/MySQL/Excel)            │
       ╰──────────────────────────────────────────────────────────╯ */
    if (Array.isArray(req.body.assetIds) && req.body.assetIds.length) {
      const assetJSON = JSON.stringify(req.body.assetIds);

      await conn.promise().query(
        `INSERT INTO dashboard_and_asset_info
           (dashboard_info_id, asset_id, platform,
            query_prompt, summary_prompt, graph_prompt, is_ai_enabled)
         VALUES (?,?,?,?,?,?,?)`,
        [
          dashId,
          assetJSON,
          req.body.databasePlatform || null,
          req.body.queryPrompt ?? null,
          req.body.summaryPrompt ?? null,
          req.body.graphPrompt ?? null,
          aiFlag
        ]
      );

      await conn.promise().commit();
      return res.status(201).json({ message: "saved", insertId: dashId });
    }

    /* ╭──────────────────────────────────────────────────────────╮
       │  1️⃣  NEW  SNOWFLAKE                                     │
       ╰──────────────────────────────────────────────────────────╯ */
    if (req.body.databasePlatform === "Snowflake") {
      const { accountId, warehouse, database, schema, tables = [] } = req.body;

      if (!accountId || !warehouse || !database || !schema || !tables.length)
        throw { status: 400, msg: "Missing Snowflake account / WH / DB / schema / table" };

      /* verify config */
      const [[cfg]] = await conn.promise().query(
        `SELECT id FROM snowflake_config
          WHERE admin_id = ? AND account_id = ?`,
        [req.body.userDetails.adminId, accountId]
      );
      if (!cfg) throw { status: 404, msg: "Snowflake configuration not found" };

      /* create asset rows */
      const assetRows = tables.map(({ tableName, tableDescription }) => [
        req.body.userDetails.adminId,
        req.body.userDetails.organisationId,
        cfg.id,
        "Snowflake",
        warehouse,
        database,
        schema,
        tableName,
        tableDescription ?? null,
        uuidv4()
      ]);
      const [assetRes] = await conn
        .promise()
        .query(
          `INSERT INTO snowflake_table_asset
             (admin_id, org_id, snowflake_config_id, platform,
              warehouse_name, database_name, schema_name,
              table_name, table_description, asset_uuid)
           VALUES ?`,
          [assetRows]
        );
      /* collect inserted IDs */
      const first = assetRes.insertId;
      const ids = assetRows.map((_, i) => first + i);
      const assetJSON = JSON.stringify(ids);

      await conn.promise().query(
        `INSERT INTO dashboard_and_asset_info
           (dashboard_info_id, asset_id, platform,
            query_prompt, summary_prompt, graph_prompt, is_ai_enabled)
         VALUES (?,?,?,?,?,?,?)`,
        [
          dashId,
          assetJSON,
          "Snowflake",
          req.body.queryPrompt ?? null,
          req.body.summaryPrompt ?? null,
          req.body.graphPrompt ?? null,
          aiFlag
        ]
      );
    }

    /* ╭──────────────────────────────────────────────────────────╮
       │  2️⃣  NEW  MySQL                                         │
       ╰──────────────────────────────────────────────────────────╯ */
    else if (req.body.databasePlatform === "MySQL") {
      const { mysqlConfigId, mysqlDatabase, tables = [] } = req.body;

      if (!mysqlConfigId && mysqlConfigId !== 0)
        throw { status: 400, msg: "Missing MySQL config ID" };
      if (!mysqlDatabase)
        throw { status: 400, msg: "Missing MySQL database" };
      if (!tables.length)
        throw { status: 400, msg: "Missing MySQL tables" };

      /* verify config */
      const [[cfg]] = await conn.promise().query(
        `SELECT id FROM mysql_config
          WHERE admin_id = ? AND id = ?`,
        [req.body.userDetails.adminId, mysqlConfigId]
      );
      if (!cfg) throw { status: 404, msg: "MySQL configuration not found" };

      const assetRows = tables.map(({ tableName, tableDescription }) => [
        req.body.userDetails.adminId,
        req.body.userDetails.organisationId,
        mysqlConfigId,
        "MySQL",
        mysqlDatabase,
        tableName,
        tableDescription ?? null,
        uuidv4()
      ]);
      const [assetRes] = await conn.promise().query(
        `INSERT INTO mysql_table_asset
           (admin_id, org_id, mysql_config_id, platform,
            database_name, table_name, table_description, asset_uuid)
         VALUES ?`,
        [assetRows]
      );
      const first = assetRes.insertId;
      const ids = assetRows.map((_, i) => first + i);
      const assetJSON = JSON.stringify(ids);

      await conn.promise().query(
        `INSERT INTO dashboard_and_asset_info
           (dashboard_info_id, asset_id, platform,
            query_prompt, summary_prompt, graph_prompt, is_ai_enabled)
         VALUES (?,?,?,?,?,?,?)`,
        [
          dashId,
          assetJSON,
          "MySQL",
          req.body.queryPrompt ?? null,
          req.body.summaryPrompt ?? null,
          req.body.graphPrompt ?? null,
          aiFlag
        ]
      );
    }

    /* ╭──────────────────────────────────────────────────────────╮
       │  3️⃣  NEW  EXCEL  (Documents)                            │
       ╰──────────────────────────────────────────────────────────╯ */
    else if (req.body.databasePlatform === "Excel") {
      const file = req.file;
      if (!file) throw { status: 400, msg: "No Excel file uploaded" };

      const buf = fs.readFileSync(file.path);
      const s3Key = `excel-${file.originalname}-${uuidv4()}`;

      await s3Client.send(
        new PutObjectCommand({
          Bucket: process.env.S3_BUCKET,
          Key: s3Key,
          Body: buf
        })
      );
      await unlink(file.path).catch(() => { });

      const [assetRes] = await conn.promise().query(
        `INSERT INTO excel_table_asset
           (admin_id, org_id, asset_uuid, s3_key,
            platform, table_name, created_at)
         VALUES (?,?,?,?,?,?,NOW())`,
        [
          req.body.userDetails.adminId,
          req.body.userDetails.organisationId,
          uuidv4(),
          s3Key,
          "Excel",
          file.originalname
        ]
      );
      const assetJSON = JSON.stringify([assetRes.insertId]);

      await conn.promise().query(
        `INSERT INTO dashboard_and_asset_info
           (dashboard_info_id, asset_id, platform,
            query_prompt, summary_prompt, graph_prompt, is_ai_enabled)
         VALUES (?,?,?,?,?,?,?)`,
        [
          dashId,
          assetJSON,
          "Excel",
          req.body.queryPrompt ?? null,
          req.body.summaryPrompt ?? null,
          req.body.graphPrompt ?? null,
          aiFlag
        ]
      );
    }

    await conn.promise().commit();
    res.status(201).json({ message: "saved", insertId: dashId });
  } catch (e) {
    await conn.promise().rollback();
    const status = e.status || 500;
    res.status(status).json({ message: e.msg || "Internal Server Error" });
    console.error("saveTableauDashboardDetailsWithAttributes:", e);
  } finally {
    connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(conn);
  }
};


// exports.editTableauDashboard = async function (request, res) {
//   const dashboardId = request.params.dashboardId;
//   const connection =
//     connectionProvider.mysqlConnectionStringProvider.getMysqlConnection();
//   const query = `select * from dashboard_info where dashboard_embed_id=? and id !=?`;
//   const payload = [request.body.dashboardEmbedLink, dashboardId];
//   // const excludedUsers = request.body.excludeUsers;
//   // console.log("excludedUsers", excludedUsers);
//   connection.query(query, payload, function (err, rows, fields) {
//     if (err) {
//       res.status(500).send("Internal Server Error");
//       connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
//         connection
//       );
//     } else {
//       if (rows.length) {
//         res.status(200).json({ message: "Dashboard already exists" });
//         connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
//           connection
//         );
//       } else {
//         const query1 =
//           "select * from trusted_attribute_info where dashboard_info_id=?";
//         const queryPayload1 = [dashboardId];
//         connection.query(query1, queryPayload1, function (err, rows1, fields) {
//           if (err) {
//             res.status(500).send("Internal Server Error");
//             connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
//               connection
//             );
//           } else {
//             let query = null;
//             let payload = null;
//             // let excludeUserQuery = null;
//             // let excludeUserPayload = null;
//             let rows1InsertId = rows1[0]?.id;
//             if (rows1.length && request.body.isTrustedChecked) {
//               // update
//               let filter = JSON.stringify([
//                 {
//                   column: request.body.trustedAttributeColumnName,
//                   operator: "IN",
//                   values: [request.body.trustedAttributeValue.toLowerCase()],
//                 },
//               ]);
//               // excludeUserQuery = `delete from trusted_attribute_excluded_users where dashboard_id = ?`;
//               // excludeUserPayload = dashboardId;
//               query = `update trusted_attribute_info set filter_info = ? where id = ?`;
//               payload = [filter, rows1[0].id];
//             } else if (!rows1.length && request.body.isTrustedChecked) {
//               // create
//               let filter = JSON.stringify([
//                 {
//                   column: request.body.trustedAttributeColumnName,
//                   operator: "IN",
//                   values: [request.body.trustedAttributeValue.toLowerCase()],
//                 },
//               ]);
//               // if (excludedUsers.length > 0) {
//               //   excludeUserQuery = `insert into trusted_attribute_excluded_users (trusted_row_id, excluded_user_id, dashboard_id) values ?`;
//               //   //  excludeUserPayload = excludedUsers.map((user) => [user.value,rowId,insertId]);
//               // }
//               query =
//                 "insert into trusted_attribute_info (dashboard_info_id, filter_info) values (?,?)"; // post api
//               payload = [dashboardId, filter];
//             } else if (rows1.length && !request.body.isTrustedChecked) {
//               // delete
//               // excludeUserQuery = `delete from trusted_attribute_excluded_users where dashboard_id = ?`;
//               // excludeUserPayload = dashboardId;
//               query = "delete from trusted_attribute_info where id = ?";
//               payload = [rows1[0].id];
//             }
//             if (query) {
//               connection.query(query, payload, function (err, rows, fields) {
//                 //
//                 if (err) {
//                   res.status(500).send("Internal Server Error");
//                   connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
//                     connection
//                   );
//                 } else {
//                   const query = `update dashboard_info set dashboard_name = ? , dashboard_embed_id = ?, trusted_attribute = ? where id = ?`;
//                   const payload = [
//                     request.body.dashboardName,
//                     request.body.dashboardEmbedLink,
//                     request.body.isTrustedChecked ? 1 : 0,
//                     dashboardId,
//                   ];

//                   connection.query(
//                     query,
//                     payload,
//                     function (err, rows2, fields) {
//                       if (err) {
//                         res.status(500).send("Internal Server Error");
//                         connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
//                           connection
//                         );
//                       } else {
//                         res.status(200).send("updated");
//                       }
//                     }
//                   );
//                 }
//               });
//             } else {
//               const query = `update dashboard_info set dashboard_name = ? , dashboard_embed_id = ?, trusted_attribute = ? where id = ?`;
//               const payload = [
//                 request.body.dashboardName,
//                 request.body.dashboardEmbedLink,
//                 request.body.isTrustedChecked ? 1 : 0,
//                 dashboardId,
//               ];

//               connection.query(query, payload, function (err, rows2, fields) {
//                 if (err) {
//                   res.status(500).send("Internal Server Error");
//                   connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
//                     connection
//                   );
//                 } else {
//                   res.status(200).send("updated");
//                 }
//               });
//             }
//           }
//         });
//       }
//     }
//   });
// };

exports.editTableauDashboard = async (req, res) => {
  const dashboardId = req.params.dashboardId;

  /* ── unpack request ─────────────────────────────────────────── */
  const {
    dashboardName,
    dashboardEmbedLink,

    /* trusted-attribute */
    isTrustedChecked,
    trustedAttributeColumnName,
    trustedAttributeValue,
    excludeUsers = [],

    /* AI */
    ai_is_enabled = 0,

    /* platform selector */
    databasePlatform = "",
    assetIds = [],

    /* Snowflake */
    accountId, warehouse, database, schema, tables = [],

    /* MySQL */
    mysqlConfigId, mysqlDatabase, mysqlTables = [],

    /* prompts */
    queryPrompt, summaryPrompt, graphPrompt,

    userDetails: { adminId, organisationId }
  } = req.body;

  const aiFlag = Number(ai_is_enabled ?? 0);
  const safeParse = (x) => { try { return Array.isArray(x) ? x : JSON.parse(x); } catch { return []; } };

  const conn =
    connectionProvider.mysqlConnectionStringProvider.getMysqlConnection();

  try {
    /* dup-check for embedLink */
    const [dup] = await conn.promise().query(
      `SELECT 1
         FROM dashboard_info
        WHERE dashboard_embed_id = ?
          AND id               <> ?`,
      [dashboardEmbedLink, dashboardId]
    );
    if (dup.length)
      return res.status(409).json({ message: "Dashboard already exists" });

    await conn.promise().beginTransaction();

    /* ────────────────────────────────────────────────────────────
       1. TRUSTED ATTRIBUTE block  (same as DOMO)
       ──────────────────────────────────────────────────────────── */
    const [currTA] = await conn.promise().query(
      `SELECT id
         FROM trusted_attribute_info
        WHERE dashboard_info_id = ?`,
      [dashboardId]
    );
    let taRowId = currTA[0]?.id ?? null;

    const filterJson = JSON.stringify([
      {
        column: trustedAttributeColumnName,
        operator: "IN",
        values: [String(trustedAttributeValue || "").toLowerCase()]
      }
    ]);

    if (isTrustedChecked) {
      if (taRowId) {
        await conn.promise().query(
          `UPDATE trusted_attribute_info
              SET filter_info = ?
            WHERE id = ?`,
          [filterJson, taRowId]
        );
      } else {
        const [ins] = await conn.promise().query(
          `INSERT INTO trusted_attribute_info
             (dashboard_info_id, filter_info)
           VALUES (?,?)`,
          [dashboardId, filterJson]
        );
        taRowId = ins.insertId;
      }

      /* exclude users */
      await conn.promise().query(
        `DELETE FROM trusted_attribute_excluded_users
          WHERE dashboard_id = ?`,
        [dashboardId]
      );
      if (excludeUsers.length) {
        const rows = excludeUsers.map(u => [
          taRowId,
          u.value,
          dashboardId
        ]);
        await conn.promise().query(
          `INSERT INTO trusted_attribute_excluded_users
             (trusted_row_id, excluded_user_id, dashboard_id)
           VALUES ?`,
          [rows]
        );
      }
    } else {
      if (taRowId)
        await conn.promise().query(
          `DELETE FROM trusted_attribute_info WHERE id = ?`, [taRowId]
        );
      await conn.promise().query(
        `DELETE FROM trusted_attribute_excluded_users
          WHERE dashboard_id = ?`,
        [dashboardId]
      );
    }

    /* ────────────────────────────────────────────────────────────
       2. update dashboard_info basics
       ──────────────────────────────────────────────────────────── */
    await conn.promise().query(
      `UPDATE dashboard_info
          SET dashboard_name     = ? ,
              dashboard_embed_id = ? ,
              trusted_attribute  = ?
        WHERE id = ?`,
      [dashboardName, dashboardEmbedLink, isTrustedChecked ? 1 : 0, dashboardId]
    );

    /* ────────────────────────────────────────────────────────────
       3. link row & existing assets
       ──────────────────────────────────────────────────────────── */
    const [linkRows] = await conn.promise().query(
      `SELECT id, asset_id, platform
         FROM dashboard_and_asset_info
        WHERE dashboard_info_id = ?`,
      [dashboardId]
    );
    const linkRowId = linkRows[0]?.id ?? null;
    const oldAssetArr = safeParse(linkRows[0]?.asset_id) || [];

    /* ────────────────────────────────────────────────────────────
       4. AI OFF → just flip flag & exit
       ──────────────────────────────────────────────────────────── */
    if (aiFlag === 0) {
      if (linkRowId) {
        await conn.promise().query(
          `UPDATE dashboard_and_asset_info
              SET is_ai_enabled = 0
            WHERE id = ?`,
          [linkRowId]
        );
      }
      await conn.promise().commit();
      return res.status(200).json({ message: "updated" });
    }

    /* ────────────────────────────────────────────────────────────
       5. asset upsert
       ──────────────────────────────────────────────────────────── */
    let newAssetArr = [];

    if (Array.isArray(assetIds) && assetIds.length) {
      newAssetArr = assetIds;
    }

    /* --- Snowflake --- */
    else if (databasePlatform === "Snowflake") {
      const tblArr = Array.isArray(tables) && tables.length ? tables : [];

      if (!accountId || !warehouse || !database || !schema || !tblArr.length) {
        await conn.promise().rollback();
        return res.status(400).json({
          message: "Missing Snowflake account / warehouse / database / schema / table"
        });
      }

      const [[cfg]] = await conn.promise().query(
        `SELECT id
           FROM snowflake_config
          WHERE admin_id = ? AND account_id = ?`,
        [adminId, accountId]
      );
      if (!cfg) {
        await conn.promise().rollback();
        return res.status(404).json({ message: "Snowflake configuration not found" });
      }
      const snowflakeConfigId = cfg.id;

      const [existRows] = oldAssetArr.length
        ? await conn.promise().query(
          `SELECT id, table_name
             FROM snowflake_table_asset
            WHERE id IN (?)`,
          [oldAssetArr]
        )
        : [[]];
      const existMap = new Map(existRows.map(r => [r.table_name, r]));

      for (const t of tblArr) {
        const ex = existMap.get(t.tableName);
        if (ex) {
          await conn.promise().query(
            `UPDATE snowflake_table_asset
                SET snowflake_config_id = ? ,
                    warehouse_name      = ? ,
                    database_name       = ? ,
                    schema_name         = ? ,
                    table_description   = ?
              WHERE id = ?`,
            [
              snowflakeConfigId,
              warehouse,
              database,
              schema,
              t.tableDescription || "",
              ex.id
            ]
          );
          newAssetArr.push(ex.id);
          existMap.delete(t.tableName);
        } else {
          const [ins] = await conn.promise().query(
            `INSERT INTO snowflake_table_asset
               (admin_id, org_id, snowflake_config_id, platform,
                warehouse_name, database_name, schema_name,
                table_name, table_description, asset_uuid)
             VALUES (?,?,?,?,?,?,?,?,?,?)`,
            [
              adminId, organisationId, snowflakeConfigId, "Snowflake",
              warehouse, database, schema,
              t.tableName, t.tableDescription || "", uuidv4()
            ]
          );
          newAssetArr.push(ins.insertId);
        }
      }
      const del = Array.from(existMap.values()).map(r => r.id);
      if (del.length)
        await conn.promise().query(`DELETE FROM snowflake_table_asset WHERE id IN (?)`, [del]);
    }

    /* --- MySQL --- */
    else if (databasePlatform === "MySQL") {
      const tblArr = Array.isArray(mysqlTables) && mysqlTables.length ? mysqlTables : [];

      if (!mysqlConfigId || !mysqlDatabase || !tblArr.length) {
        await conn.promise().rollback();
        return res.status(400).json({
          message: "Missing MySQL config / database / table"
        });
      }

      const [[cfg]] = await conn.promise().query(
        `SELECT id
           FROM mysql_config
          WHERE admin_id = ? AND id = ?`,
        [adminId, mysqlConfigId]
      );
      if (!cfg) {
        await conn.promise().rollback();
        return res.status(404).json({ message: "MySQL configuration not found" });
      }

      const [existRows] = oldAssetArr.length
        ? await conn.promise().query(
          `SELECT id, table_name
             FROM mysql_table_asset
            WHERE id IN (?)`,
          [oldAssetArr]
        )
        : [[]];
      const existMap = new Map(existRows.map(r => [r.table_name, r]));

      for (const t of tblArr) {
        const ex = existMap.get(t.tableName);
        if (ex) {
          await conn.promise().query(
            `UPDATE mysql_table_asset
                SET mysql_config_id  = ? ,
                    database_name    = ? ,
                    table_description= ? ,
                    platform         = 'MySQL'
              WHERE id = ?`,
            [mysqlConfigId, mysqlDatabase, t.tableDescription || "", ex.id]
          );
          newAssetArr.push(ex.id);
          existMap.delete(t.tableName);
        } else {
          const [ins] = await conn.promise().query(
            `INSERT INTO mysql_table_asset
               (admin_id, org_id, mysql_config_id, platform,
                database_name, table_name, table_description, asset_uuid)
             VALUES (?,?,?,?,?,?,?,?)`,
            [
              adminId, organisationId, mysqlConfigId, "MySQL",
              mysqlDatabase, t.tableName, t.tableDescription || "", uuidv4()
            ]
          );
          newAssetArr.push(ins.insertId);
        }
      }
      const del = Array.from(existMap.values()).map(r => r.id);
      if (del.length)
        await conn.promise().query(`DELETE FROM mysql_table_asset WHERE id IN (?)`, [del]);
    }

    /* 6. link row upsert */
    const assetJSON = JSON.stringify(newAssetArr);

    if (linkRowId) {
      await conn.promise().query(
        `UPDATE dashboard_and_asset_info
            SET asset_id       = ? ,
                platform       = ? ,
                query_prompt   = ? ,
                summary_prompt = ? ,
                graph_prompt   = ? ,
                is_ai_enabled  = 1
          WHERE id = ?`,
        [
          assetJSON,
          databasePlatform,
          queryPrompt ?? null,
          summaryPrompt ?? null,
          graphPrompt ?? null,
          linkRowId
        ]
      );
    } else {
      await conn.promise().query(
        `INSERT INTO dashboard_and_asset_info
           (dashboard_info_id, asset_id, platform,
            query_prompt, summary_prompt, graph_prompt, is_ai_enabled)
         VALUES (?,?,?,?,?,?,1)`,
        [
          dashboardId,
          assetJSON,
          databasePlatform,
          queryPrompt ?? null,
          summaryPrompt ?? null,
          graphPrompt ?? null
        ]
      );
    }

    await conn.promise().commit();
    res.status(200).json({ message: "updated" });
  } catch (err) {
    console.error("editTableauDashboard:", err);
    await conn.promise().rollback();
    res.status(500).send("Internal Server Error");
  } finally {
    connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(conn);
  }
};



////////////////////////////////////////////////////////////////
//// --------- Upload / Delete Excel function -----------//////
////////////////////////////////////////////////////////////////


exports.uploadExcelFile = async function (req, res) {
  const connection = connectionProvider.mysqlConnectionStringProvider.getMysqlConnection();

  // define outside try so catch can access
  const successes = [];
  const duplicates = [];

  try {
    /* ─────────────── Validate meta ─────────────── */
    const adminId = req.body.userDetails?.adminId;
    const organisationId = req.body.userDetails?.organisationId;
    const platform = req.body.platform || 'Excel';

    if (!adminId || !organisationId) {
      return res.status(400).json({ error: 'Admin ID and Organization ID are required' });
    }

    const files = req.files || [];
    if (files.length === 0) {
      return res.status(400).json({ error: 'No files uploaded' });
    }

    /* ───────────  Begin MySQL txn ─────────── */
    await new Promise((resolve, reject) =>
      connection.beginTransaction(err => (err ? reject(err) : resolve()))
    );

    /* ───────────  Loop over uploads ─────────── */
    for (const file of files) {
      /* 1. duplicate check */
      const [existingRows] = await new Promise((resolve, reject) => {
        connection.query(
          `SELECT id FROM excel_table_asset
           WHERE admin_id = ? AND org_id = ? AND table_name = ?`,
          [adminId, organisationId, file.originalname],
          (err, rows) => (err ? reject(err) : resolve([rows]))
        );
      });

      if (existingRows.length > 0) {
        duplicates.push(file.originalname);
        await unlinkAsync(file.path);
        continue;
      }

      /* 2. S3 upload (stream) */
      const s3Key = `excel-${uuidv4()}-${encodeURIComponent(file.originalname)}`;
      const assetUuid = uuidv4();

      try {
        await s3Client.send(
          new PutObjectCommand({
            Bucket: process.env.S3_BUCKET,
            Key: s3Key,
            Body: fs.createReadStream(file.path)
          })
        );
      } catch (s3Err) {
        await connection.rollback();
        return res.status(500).json({ error: `Failed to upload ${file.originalname} to S3` });
      } finally {
        await unlinkAsync(file.path);
      }

      /* 3. DB insert */
      await new Promise((resolve, reject) => {
        connection.query(
          `INSERT INTO excel_table_asset
           (admin_id, org_id, asset_uuid, s3_key, platform, table_name, created_at)
           VALUES (?, ?, ?, ?, ?, ?, NOW())`,
          [adminId, organisationId, assetUuid, s3Key, platform, file.originalname],
          err => (err ? reject(err) : resolve())
        );
      });

      successes.push({ tableName: file.originalname, s3Key, assetUuid });
    } // end for

    await new Promise((resolve, reject) =>
      connection.commit(err => (err ? reject(err) : resolve()))
    );

    /* ───────────  Build response ─────────── */
    if (successes.length === 0) {
      // every chosen file was duplicate → 400 so frontend can warn
      return res.status(400).json({
        message: 'Dataset(s) already exist with identical name',
        duplicates: duplicates
      });
    }

    // some succeeded; duplicates (if any) are informational
    return res.status(200).json({
      message: duplicates.length
        ? 'Upload completed – some duplicates were skipped'
        : 'All files uploaded successfully',
      successes,
      duplicates
    });

  } catch (err) {
    console.error('Unexpected error:', err);
    try {
      await new Promise((resolve, reject) =>
        connection.rollback(err2 => (err2 ? reject(err2) : resolve()))
      );
    } finally {
      // delete any S3 objects we just uploaded but rolled back
      for (const s of successes) {
        try {
          await s3Client.send(
            new DeleteObjectCommand({ Bucket: process.env.S3_BUCKET, Key: s.s3Key })
          );
        } catch (_) { /* ignore cleanup failures */ }
      }
    }
    return res.status(500).json({ error: 'Internal Server Error' });
  } finally {
    connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(connection);
  }
};

exports.deleteExcelDataset = async function (req, res) {
  const connection = connectionProvider.mysqlConnectionStringProvider.getMysqlConnection();

  try {
    const { id } = req.body;
    if (!id) return res.status(400).json({ error: 'Dataset id is required' });

    /* ── 1. fetch S3 key ───────────────────────────────────── */
    const rows = await new Promise((resolve, reject) => {
      connection.query('SELECT s3_key FROM excel_table_asset WHERE id = ?', [id],
        (err, result) => (err ? reject(err) : resolve(result)));
    });

    if (!rows.length) {
      return res.status(404).json({ error: 'Dataset not found' });
    }

    const { s3_key: s3Key } = rows[0];

    /* ── 2. delete from S3  ────────────────────────────────── */
    try {
      await s3Client.send(new DeleteObjectCommand({
        Bucket: process.env.S3_BUCKET,
        Key: s3Key,
      }));
      console.log(`[Excel-dataset] Deleted from S3 → ${s3Key}`);
    } catch (s3Err) {
      console.error('Error deleting from S3:', s3Err);
      // We’ll still attempt to delete the DB row so we don’t leave orphans
    }

    /* ── 3. delete from DB ─────────────────────────────────── */
    await new Promise((resolve, reject) => {
      connection.query('DELETE FROM excel_table_asset WHERE id = ?', [id],
        (err) => (err ? reject(err) : resolve()));
    });

    /* ── 4. done  ──────────────────────────────────────────── */
    res.status(200).json({ message: 'Excel dataset deleted successfully' });
  } catch (err) {
    console.error('[deleteExcelDataset] Unexpected error:', err);
    res.status(500).json({ error: 'Internal Server Error' });
  } finally {
    connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(connection);
  }
};


////////////////////////////////////////////////////////////////
//// --------- Snowflake Configration functions -----------//////
////////////////////////////////////////////////////////////////

// Function to fetch Snowflake configuration details
exports.getSnowflakeConfigById = async function (req, res) {
  const connection =
    connectionProvider.mysqlConnectionStringProvider.getMysqlConnection();
  const { adminId } = req.body.userDetails// Ensure this matches the header name you send from the frontend
  const queryStatement =
    "select * from snowflake_config where admin_id = ?";

  // Extract adminId from headers
  const payload = [adminId];
  console.log('adminId', adminId);

  connection.query(queryStatement, payload, function (err, rows, fields) {
    if (err) {
      res.status(500).send("Internal Server Error");
      connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
        connection
      );
    } else if (rows.length === 0) {
      res.status(404).send("Snowflake configuration not found");
      connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
        connection
      );
    } else {
      res.json({ snowflakeConfig: rows });
      connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
        connection
      );
    }
  });
};

exports.saveSnowflakeConfiguration = async function (req, res) {
  const { adminId, organisationId } = req.body.userDetails
  const connection = connectionProvider.mysqlConnectionStringProvider.getMysqlConnection();

  try {
    const queryStatement = `
      INSERT INTO snowflake_config
      (admin_id, org_id, username, password, account_id, created_at)
      VALUES (?, ?, ?, ?,?, NOW())
    `;

    const payload = [
      adminId,
      organisationId,
      req.body.username.trim(),
      req.body.password.trim(),
      req.body.accountId.trim(),
    ];

    connection.query(queryStatement, payload, function (err, rows, fields) {
      if (err) {
        if (err.code === 'ER_DUP_ENTRY' && err.sqlMessage.includes('account_id')) {
          res.status(409).json({
            error: 'Account ID already exists. Please use a different Account ID.'
          });
        } else {
          console.error('Database error:', err);
          res.status(500).json({
            error: 'Internal Server Error'
          });
        }
      } else {
        res.json({
          message: 'Snowflake configuration saved successfully',
          data: rows
        });
      }
    });

  } catch (error) {
    console.error('Unexpected error:', error);
    res.status(500).json({
      error: 'Internal Server Error'
    });
  } finally {
    connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(connection);
  }
};

exports.updateSnowflakeConfiguration = async function (req, res) {
  const connection = connectionProvider.mysqlConnectionStringProvider.getMysqlConnection();

  try {
    // Extract necessary data from the request
    const adminId = req.body.userDetails.adminId;
    const username = req.body.username.trim();
    const password = req.body.password.trim();
    const accountId = req.body.accountId.trim();
    const configId = req.body.configId; // Ensure configId is sent in the request body

    // First, check if the account_id exists in another record
    const checkQuery = `
      SELECT id FROM snowflake_config 
      WHERE account_id = ? AND id != ?
    `;
    const checkPayload = [accountId, configId];

    connection.query(checkQuery, checkPayload, function (checkErr, checkRows) {
      if (checkErr) {
        console.error('Database error during account_id check:', checkErr);
        res.status(500).json({ error: 'Internal Server Error' });
        connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(connection);
      } else if (checkRows.length > 0) {
        // account_id exists in another record
        res.status(409).json({ error: 'Account ID already exists. Please use a different Account ID.' });
        connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(connection);
      } else {
        // Proceed to update
        const updateQuery = `
          UPDATE snowflake_config 
          SET username = ?, password = ?, account_id = ?, last_updated_at = NOW() 
          WHERE admin_id = ? AND id = ?
        `;
        const updatePayload = [username, password, accountId, adminId, configId];

        connection.query(updateQuery, updatePayload, function (updateErr, updateResult) {
          if (updateErr) {
            console.error('Database error during update:', updateErr);
            res.status(500).json({ error: 'Internal Server Error' });
          } else {
            res.json({ message: 'Snowflake configuration updated successfully' });
          }
          connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(connection);
        });
      }
    });
  } catch (error) {
    console.error('Unexpected error:', error);
    res.status(500).json({ error: 'Internal Server Error' });
    connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(connection);
  }
};

exports.deleteSnowflakeConfiguration = async function (req, res) {
  const connection = connectionProvider.mysqlConnectionStringProvider.getMysqlConnection();

  try {
    // Get adminId from req.body.userDetails.adminId
    const adminId = req.body.userDetails.adminId;
    const accountId = req.body.accountId;

    // Ensure accountId is provided
    if (!accountId) {
      res.status(400).json({ error: 'Account ID is required' });
      return;
    }

    const queryStatement = `
      DELETE FROM snowflake_config 
      WHERE admin_id = ? AND account_id = ?
    `;

    const payload = [adminId, accountId.trim()];

    connection.query(queryStatement, payload, function (err, result) {
      if (err) {
        console.error('Database error:', err);
        res.status(500).json({ error: 'Internal Server Error' });
      } else if (result.affectedRows === 0) {
        res.status(404).json({ error: 'Snowflake configuration not found' });
      } else {
        res.json({
          message: 'Snowflake configuration deleted successfully'
        });
      }
    });
  } catch (error) {
    console.error('Unexpected error:', error);
    res.status(500).json({ error: 'Internal Server Error' });
  } finally {
    connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(connection);
  }
};




///////////////////////////////////////////////////////////////////////////////////////////////
//// --------- Functions to fetch Snowflake Credentials and Create Connection -----------//////
///////////////////////////////////////////////////////////////////////////////////////////////

/***************************************
 * 1) Get Snowflake credentials
 ***************************************/
exports.getSnowflakeCredentials = function (accountId) {
  return new Promise((resolve, reject) => {
    const connection = connectionProvider.mysqlConnectionStringProvider.getMysqlConnection();
    const queryStatement = `
      SELECT username, password, account_id, created_at 
      FROM snowflake_config 
      WHERE account_id = ?
    `;
    const payload = [accountId];

    connection.query(queryStatement, payload, (err, rows) => {
      // Always close MySQL connection
      connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(connection);

      if (err) {
        return reject(err);
      }
      if (rows && rows.length > 0) {
        return resolve(rows[0]);
      }
      // Provide a consistent error when no credentials are found
      return reject(new Error('No Snowflake credentials found.'));
    });
  });
};


/***************************************
 * 2) Create Snowflake Connection
 ***************************************/
exports.createSnowflakeConnection = async function (accountId, username) {
  try {
    const credentials = await exports.getSnowflakeCredentials(accountId);

    // If username is provided, verify it matches the credentials
    // Otherwise, use the username from the retrieved credentials
    if (username && credentials.username !== username) {
      throw new Error('Username mismatch: The provided username does not match the credentials.');
    }

    // Use the username from credentials if none is provided
    username = username || credentials.username;

    const connectionConfig = {
      account: credentials.account_id,
      username: credentials.username,
      password: credentials.password
    };

    // Create a new Snowflake connection
    const snowflakeConnection = snowflake.createConnection(connectionConfig);

    // Wrap connect in a promise for async/await
    return new Promise((resolve, reject) => {
      snowflakeConnection.connect((err) => {
        if (err) {
          return reject(err);
        }
        return resolve(snowflakeConnection);
      });
    });
  } catch (err) {
    // Bubble up the error
    throw err;
  }
};


/***************************************
 * 3) Helper for executing queries
 ***************************************/
function executeQuery(connection, sqlText) {
  return new Promise((resolve, reject) => {
    connection.execute({
      sqlText,
      complete: (err, stmt, rows) => {
        if (err) {
          return reject(err);
        }
        return resolve(rows);
      }
    });
  });
}


/***************************************
 * 4) Get Snowflake Accounts
 ***************************************/
exports.getSnowflakeAccounts = function (req, res) {
  const adminId = req.body.userDetails.adminId;
  console.log('adminId', adminId)
  if (!adminId) {
    return res.status(400).json({ error: 'adminId is required' });
  }

  const connection = connectionProvider.mysqlConnectionStringProvider.getMysqlConnection();
  const queryStatement = `
    SELECT account_id, username 
    FROM snowflake_config 
    WHERE admin_id = ?
  `;
  const payload = [adminId];

  connection.query(queryStatement, payload, (err, rows) => {
    connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(connection);

    if (err) {
      return res.status(500).json({ error: 'Error fetching Snowflake accounts' });
    }

    return res.json({ accounts: rows });
  });
};

/***************************************
 * 5) Get Snowflake Warehouses
 ***************************************/
exports.getSnowflakeWarehouses = async (req, res) => {
  const { accountId, username } = req.query;
  if (!accountId || !username) {
    return res.status(400).json({ error: 'accountId and username are required' });
  }

  let connection;
  try {
    connection = await exports.createSnowflakeConnection(accountId, username);
    const warehouseQueryRes = await executeQuery(connection, 'SHOW WAREHOUSES;');
    return res.json({ warehouses: warehouseQueryRes });
  } catch (err) {
    return res.status(500).json({ error: 'Error fetching warehouses' });
  } finally {
    if (connection) {
      connection.destroy();
    }
  }
};

/***************************************
 * 6) Get Snowflake Databases
 ***************************************/
exports.getSnowflakeDatabases = async (req, res) => {
  const { warehouse, accountId, username } = req.query;
  if (!warehouse || !accountId || !username) {
    return res.status(400).json({ error: 'warehouse, accountId, and username are required' });
  }

  let connection;
  try {
    connection = await exports.createSnowflakeConnection(accountId, username);

    // Set the desired warehouse
    await executeQuery(connection, `USE WAREHOUSE "${warehouse}";`);

    // Fetch list of databases
    const databaseQueryRes = await executeQuery(connection, 'SHOW DATABASES;');
    return res.json({ databases: databaseQueryRes });
  } catch (err) {
    return res.status(500).json({ error: 'Error fetching databases' });
  } finally {
    if (connection) {
      connection.destroy();
    }
  }
};


/***************************************
 * 7) Get Snowflake Schemas
 ***************************************/
exports.getSnowflakeSchemas = async (req, res) => {
  const { warehouse, database, accountId, username } = req.query;
  if (!warehouse || !database || !accountId || !username) {
    return res.status(400).json({ error: 'warehouse, database, accountId, and username are required' });
  }

  let connection;
  try {
    connection = await exports.createSnowflakeConnection(accountId, username);

    // Specify warehouse & DB
    await executeQuery(connection, `USE WAREHOUSE "${warehouse}";`);
    await executeQuery(connection, `USE DATABASE "${database}";`);

    // Fetch list of schemas
    const schemaQueryRes = await executeQuery(connection, 'SHOW SCHEMAS;');
    return res.json({ schemas: schemaQueryRes });
  } catch (err) {
    return res.status(500).json({ error: 'Error fetching schemas' });
  } finally {
    if (connection) {
      connection.destroy();
    }
  }
};


/***************************************
 * 8) Get Snowflake Tables
 ***************************************/
exports.getSnowflakeTables = async (req, res) => {
  const { warehouse, database, schema, accountId, username } = req.query;
  if (!warehouse || !database || !schema || !accountId || !username) {
    return res.status(400).json({ error: 'warehouse, database, schema, accountId, and username are required' });
  }

  let connection;
  try {
    connection = await exports.createSnowflakeConnection(accountId, username);

    // Specify warehouse, DB & schema
    await executeQuery(connection, `USE WAREHOUSE "${warehouse}";`);
    await executeQuery(connection, `USE DATABASE "${database}";`);
    await executeQuery(connection, `USE SCHEMA "${schema}";`);

    // Fetch tables
    const tablesQueryRes = await executeQuery(connection, 'SHOW TABLES;');

    if (!Array.isArray(tablesQueryRes)) {
      return res.status(500).json({ error: 'Invalid data format received from Snowflake' });
    }

    return res.json({ tables: tablesQueryRes });
  } catch (err) {
    return res.status(500).json({ error: 'Error fetching tables' });
  } finally {
    if (connection) {
      connection.destroy();
    }
  }
};



//////////////////////////////////////////////////////////////////////////////////
//// --------- CRUD Functions Snowflake Credentials into Database  -----------////
//////////////////////////////////////////////////////////////////////////////////


/**
 * Save one or more Snowflake table assets.
 * If uploadMode === 'combine' the freshly-inserted IDs are gathered,
 * written into combined_table_asset.asset_id (JSON array),
 * and that combined asset’s ID is recorded back on every child row.
 */
exports.saveSnowflakeTableAssetCredentials = async (req, res) => {
  const connection =
    connectionProvider.mysqlConnectionStringProvider.getMysqlConnection();

  try {
    /* ────── parse & basic validation ────── */
    const {
      platform,
      warehouseName,
      databaseName,
      schemaName,
      tables = [],
      accountId,
      datasetName = null,
      uploadMode = 'single',
      userDetails = {}
    } = req.body;

    const adminId = userDetails.adminId;
    const organisationId = userDetails.organisationId;

    if (!adminId) return res.status(400).json({ message: 'Admin ID is required.' });
    if (!accountId) return res.status(400).json({ message: 'Account ID is required.' });

    /** tables must be [{ tableName, tableDescription? }] */
    if (
      !Array.isArray(tables) ||
      tables.length === 0 ||
      tables.some(t => !t.tableName || typeof t.tableName !== 'string')
    ) {
      return res.status(400).json({ message: 'At least one valid table entry is required.' });
    }

    if (uploadMode === 'combine' && tables.length > 3) {
      return res.status(400).json({ message: 'Only 3 tables are allowed to combine.' });
    }

    /* ────── 1. locate snowflake_config.id ────── */
    const [cfgRows] = await connection
      .promise()
      .query(
        'SELECT id FROM snowflake_config WHERE admin_id = ? AND account_id = ?',
        [adminId, accountId]
      );

    if (!cfgRows.length)
      return res.status(404).json({ message: 'Snowflake configuration not found.' });

    const snowflakeConfigId = cfgRows[0].id;

    /* ────── 2. weed out duplicates ────── */
    const names = tables.map(t => t.tableName.trim());
    const inClause = names.map(() => '?').join(',');
    const [dupRows] = await connection.promise().query(
      `SELECT table_name FROM snowflake_table_asset
         WHERE snowflake_config_id = ?
           AND warehouse_name = ?
           AND database_name  = ?
           AND schema_name    = ?
           AND table_name IN (${inClause})`,
      [snowflakeConfigId, warehouseName, databaseName, schemaName, ...names]
    );

    const duplicates = dupRows.map(r => r.table_name);
    const toInsert = tables.filter(t => !duplicates.includes(t.tableName));

    if (!toInsert.length)
      return res.status(400).json({ message: 'Dataset already exists.' });

    /* ────── 3. bulk insert rows ────── */
    const insertSql = `
      INSERT INTO snowflake_table_asset
        (admin_id, org_id, snowflake_config_id, platform,
         warehouse_name, database_name, schema_name,
         table_name, table_description, asset_uuid)
      VALUES ?
    `;

    /** keep the uuids so we can retrieve numeric IDs afterwards */
    const rows = [];
    const uuidBucket = [];

    toInsert.forEach(t => {
      const uid = uuidv4();
      uuidBucket.push(uid);
      rows.push([
        adminId,
        organisationId,
        snowflakeConfigId,
        platform,
        warehouseName,
        databaseName,
        schemaName,
        t.tableName.trim(),
        t.tableDescription || null,
        uid
      ]);
    });

    await connection.promise().query(insertSql, [rows]);

    /* ────── 4. combine-mode post-processing ────── */
    let combinedAssetId = null;

    if (uploadMode === 'combine') {
      /* 4-a. fetch numeric IDs of the rows we just inserted */
      const placeholders = uuidBucket.map(() => '?').join(',');
      const [assetRows] = await connection.promise().query(
        `SELECT id FROM snowflake_table_asset WHERE asset_uuid IN (${placeholders})`,
        uuidBucket
      );
      const tableAssetIds = assetRows.map(r => r.id);      // [1, 2, 3]

      /* 4-b. insert into combined_table_asset */
      const [comboResult] = await connection.promise().query(
        `INSERT INTO combined_table_asset (name, asset_id, platform)
         VALUES ( ?, ?, ? )`,
        [
          datasetName || tableAssetIds.join('_'),
          JSON.stringify(tableAssetIds),      // store as JSON array
          platform
        ]
      );
      combinedAssetId = comboResult.insertId;

      /* 4-c. back-fill combined_asset_id on each child */
      const idPlaceholders = tableAssetIds.map(() => '?').join(',');
      await connection.promise().query(
        `UPDATE snowflake_table_asset
            SET combined_asset_id = ?
          WHERE id IN (${idPlaceholders})`,
        [combinedAssetId, ...tableAssetIds]
      );
    }

    /* ────── 5. respond ────── */
    res.json({
      message: 'Credentials saved successfully',
      inserted: rows.length,
      skipped: duplicates.length,
      combinedAssetId
    });
  } catch (err) {
    console.error('Snowflake SAVE error:', err);
    res.status(500).json({ message: 'Internal Server Error' });
  } finally {
    connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(connection);
  }
};

exports.updateSnowflakeTableAssetCredentials = async function (req, res) {
  const connection =
    connectionProvider.mysqlConnectionStringProvider.getMysqlConnection();

  try {
    const {
      id,
      warehouseName,
      databaseName,
      schemaName,
      tableName,
      tableDescription,
      datasetName = null,            // optional – rename combined asset
      uploadMode = 'single',
      userDetails = {}
    } = req.body;

    const adminId = userDetails.adminId;
    if (!id || !adminId)
      return res.status(400).json({ message: 'Missing id or adminId.' });

    /* ────── 1. update the individual asset row ────── */
    const sql = `
      UPDATE snowflake_table_asset
         SET warehouse_name    = ?,
             database_name     = ?,
             schema_name       = ?,
             table_name        = ?,
             table_description = ?
       WHERE id = ? AND admin_id = ?
    `;
    const payload = [
      warehouseName || null,
      databaseName || null,
      schemaName || null,
      tableName || null,
      tableDescription || null,
      id,
      adminId
    ];

    const [result] = await connection.promise().query(sql, payload);

    if (!result.affectedRows)
      return res.status(404).json({ message: 'Snowflake asset not found or no changes made.' });

    /* ────── 2. if this row belongs to a combined dataset & name changed ────── */
    if (uploadMode === 'combine' && datasetName?.trim()) {
      const [[{ combined_asset_id: comboId }]] = await connection.promise().query(
        'SELECT combined_asset_id FROM snowflake_table_asset WHERE id = ?',
        [id]
      );

      if (comboId) {
        await connection.promise().query(
          'UPDATE combined_table_asset SET name = ? WHERE id = ?',
          [datasetName.trim(), comboId]
        );
      }
    }

    res.json({ message: 'Snowflake asset updated successfully.' });
  } catch (err) {
    console.error('Snowflake UPDATE error:', err);
    res.status(500).json({ message: 'Internal Server Error' });
  } finally {
    connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(connection);
  }
};

exports.deleteSnowflakeTableAssetCredentials = async function (req, res) {
  const connection =
    connectionProvider.mysqlConnectionStringProvider.getMysqlConnection();

  try {
    const { id, userDetails = {} } = req.body;
    const adminId = userDetails.adminId;

    if (!id) return res.status(400).json({ message: 'ID is required for deletion.' });
    if (!adminId) return res.status(400).json({ message: 'Admin ID is required.' });

    /* ────── 1. confirm ownership & fetch combined_asset_id (if any) ────── */
    const [[assetRow]] = await connection.promise().query(
      'SELECT admin_id, combined_asset_id FROM snowflake_table_asset WHERE id = ?',
      [id]
    );

    if (!assetRow)
      return res.status(404).json({ message: 'Asset not found or already deleted.' });

    if (assetRow.admin_id !== adminId)
      return res.status(403).json({ message: 'Permission denied.' });

    const combinedId = assetRow.combined_asset_id;

    /* ────── 2. delete the asset row itself ────── */
    await connection.promise().query(
      'DELETE FROM snowflake_table_asset WHERE id = ?',
      [id]
    );

    /* ────── 3. if part of a combined asset, prune its JSON array ────── */
    if (combinedId) {
      const [[combo]] = await connection.promise().query(
        'SELECT asset_id FROM combined_table_asset WHERE id = ?',
        [combinedId]
      );

      if (combo) {
        let ids = JSON.parse(combo.asset_id || '[]').map(Number);
        ids = ids.filter(num => num !== Number(id));

        if (ids.length === 0) {
          /* no children left → delete the combined wrapper */
          await connection.promise().query(
            'DELETE FROM combined_table_asset WHERE id = ?',
            [combinedId]
          );
        } else {
          /* otherwise update the JSON array */
          await connection.promise().query(
            'UPDATE combined_table_asset SET asset_id = ? WHERE id = ?',
            [JSON.stringify(ids), combinedId]
          );
        }
      }
    }

    res.status(200).json({ message: 'Snowflake asset deleted successfully', id });
  } catch (err) {
    console.error('Snowflake DELETE error:', err);
    res.status(500).json({ message: 'Internal Server Error' });
  } finally {
    connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(connection);
  }
};


////////////////////////////////////////////////////////////////
//// --------- MySQL Configration functions -----------//////
////////////////////////////////////////////////////////////////

// Function to fetch MySQL configuration details
exports.getMysqlConfigById = async function (req, res) {
  const connection = connectionProvider.mysqlConnectionStringProvider.getMysqlConnection();
  const { adminId } = req.body.userDetails
  const queryStatement = `
    SELECT * FROM mysql_config WHERE admin_id = ?
  `;

  // Extract adminId from headers // Ensure this matches the header name you send from the frontend
  const payload = [adminId];
  console.log('adminId', adminId);

  connection.query(queryStatement, payload, function (err, rows, fields) {
    if (err) {
      console.error('Database error:', err);
      res.status(500).send("Internal Server Error");
      connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(connection);
    } else if (rows.length === 0) {
      res.status(404).send("MySQL configuration not found");
      connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(connection);
    } else {
      res.json({ mysqlConfig: rows });
      connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(connection);
    }
  });
};

exports.saveMysqlConfiguration = async function (req, res) {
  const { adminId, organisationId } = req.body.userDetails
  const connection = connectionProvider.mysqlConnectionStringProvider.getMysqlConnection();

  try {
    const queryStatement = `
    INSERT INTO mysql_config 
    (admin_id, org_id, username, password, host, created_at) 
      VALUES (?, ?, ?, ?,?, NOW())
  `;

    const payload = [
      adminId,
      organisationId,
      req.body.username.trim(),
      req.body.password.trim(),
      req.body.host.trim(),
    ];

    connection.query(queryStatement, payload, function (err, rows, fields) {
      if (err) {
        if (err.code === 'ER_DUP_ENTRY' && err.sqlMessage.includes('host')) {
          res.status(409).json({
            error: 'Host already exists. Please use a different value.'
          });
        } else {
          console.error('Database error:', err);
          res.status(500).json({
            error: 'Internal Server Error'
          });
        }
      } else {
        res.json({
          message: 'MySQL configuration saved successfully',
          data: rows
        });
      }
    });

  } catch (error) {
    console.error('Unexpected error:', error);
    res.status(500).json({
      error: 'Internal Server Error'
    });
  } finally {
    connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(connection);
  }
};

exports.updateMysqlConfiguration = async function (req, res) {
  const connection = connectionProvider.mysqlConnectionStringProvider.getMysqlConnection();

  try {
    // Extract necessary data from the request
    const adminId = req.body.userDetails.adminId;
    const organisationId = req.body.userDetails.organisationId;
    const username = req.body.username.trim();
    const password = req.body.password.trim();
    const host = req.body.host.trim();
    const configId = req.body.configId;

    // Check if the host exists in another record for the same admin
    const checkQuery = `
      SELECT id FROM mysql_config 
      WHERE host = ? AND id != ?
    `;
    const checkPayload = [host, configId];

    connection.query(checkQuery, checkPayload, function (checkErr, checkRows) {
      if (checkErr) {
        console.error('Database error during host check:', checkErr);
        res.status(500).json({ error: 'Internal Server Error' });
        connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(connection);
      } else if (checkRows.length > 0) {
        // The host already exists in another record
        res.status(409).json({ error: 'Host already exists. Please use a different value.' });
        connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(connection);
      } else {
        // Proceed to update
        const updateQuery = `
          UPDATE mysql_config 
          SET username = ?, password = ?, host = ?, last_updated_at = NOW() 
          WHERE admin_id = ? AND id = ? AND org_id = ?
        `;
        const updatePayload = [username, password, host, adminId, configId, organisationId];

        connection.query(updateQuery, updatePayload, function (updateErr, updateResult) {
          if (updateErr) {
            console.error('Database error during update:', updateErr);
            res.status(500).json({ error: 'Internal Server Error' });
          } else {
            res.json({ message: 'MySQL configuration updated successfully' });
          }
          connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(connection);
        });
      }
    });
  } catch (error) {
    console.error('Unexpected error:', error);
    res.status(500).json({ error: 'Internal Server Error' });
    connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(connection);
  }
};

exports.deleteMysqlConfiguration = async function (req, res) {
  const connection = connectionProvider.mysqlConnectionStringProvider.getMysqlConnection();

  try {
    // Get userId from req.body.userDetails.userId
    const userId = req.body.userDetails.userId;
    const host = req.body.host.trim();

    // Ensure host is provided
    if (!host) {
      res.status(400).json({ error: 'Host is required' });
      connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(connection);
      return;
    }

    const queryStatement = `
      DELETE FROM mysql_config 
      WHERE user_id = ? AND host = ?
    `;

    const payload = [userId, host];

    connection.query(queryStatement, payload, function (err, result) {
      if (err) {
        console.error('Database error:', err);
        res.status(500).json({ error: 'Internal Server Error' });
      } else if (result.affectedRows === 0) {
        res.status(404).json({ error: 'MySQL configuration not found' });
      } else {
        res.json({
          message: 'MySQL configuration deleted successfully'
        });
      }
      connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(connection);
    });
  } catch (error) {
    console.error('Unexpected error:', error);
    res.status(500).json({ error: 'Internal Server Error' });
    connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(connection);
  }
};


///////////////////////////////////////////////////////////////////////////////////////////////
//// --------- Functions to fetch MySQL Credentials and Create Connection -----------//////
///////////////////////////////////////////////////////////////////////////////////////////////


// Consolidated function to get MySQL credentials
exports.getMysqlCredentials = function (mysqlConfigId, host) {
  console.log('getMysqlCredentials called with mysqlConfigId:', mysqlConfigId, 'host:', host);

  return new Promise((resolve, reject) => {
    const connection = connectionProvider.mysqlConnectionStringProvider.getMysqlConnection();
    const queryStatement = 'SELECT id, host, username, password FROM mysql_config WHERE id = ? AND host = ?';
    const payload = [mysqlConfigId, host];

    console.log('Executing query:', queryStatement, 'with payload:', payload);

    connection.query(queryStatement, payload, function (err, rows, fields) {
      connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(connection);
      if (err) {
        console.error('Error fetching MySQL credentials:', err);
        reject(err);
      } else if (rows && rows.length > 0) {
        console.log('MySQL credentials found for config ID:', mysqlConfigId);
        resolve(rows[0]);
      } else {
        console.error('No MySQL credentials found for the provided mysqlConfigId and host.');
        reject(new Error('No MySQL credentials found.'));
      }
    });
  });
};

// Get MySQL hosts for a user
exports.getMysqlHosts = function (req, res) {
  const adminId = req.body.userDetails.adminId;

  if (!adminId) {
    return res.status(400).json({ error: 'adminId is required' });
  }

  const connection = connectionProvider.mysqlConnectionStringProvider.getMysqlConnection();
  const queryStatement = 'SELECT id, admin_id, host, username FROM mysql_config WHERE admin_id = ?';
  const payload = [adminId];

  console.log('Executing query:', queryStatement, 'with payload:', payload);

  connection.query(queryStatement, payload, function (err, rows, fields) {
    connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(connection);

    if (err) {
      console.error('Error fetching MySQL hosts:', err);
      return res.status(500).json({ error: 'Error fetching MySQL hosts' });
    }

    if (rows && rows.length > 0) {
      console.log('MySQL hosts found:', rows);
      return res.json({ hosts: rows });
    } else {
      console.log('No MySQL hosts found for the provided userId.');
      return res.status(404).json({ error: 'No MySQL hosts found.' });
    }
  });
};

// Create a MySQL connection using credentials fetched from the database
exports.createMysqlConnection = async function (mysqlConfigId, host, database = null) {
  console.log('createMysqlConnection called with mysqlConfigId:', mysqlConfigId, 'host:', host);

  try {
    // Get all credentials in a single query
    const credentials = await exports.getMysqlCredentials(mysqlConfigId, host);

    const connectionConfig = {
      host: credentials.host,
      user: credentials.username,
      password: credentials.password,

    };

    if (database) {
      connectionConfig.database = database;
    }

    console.log('Creating MySQL connection with config (password hidden)');

    // Create and connect the MySQL connection
    return new Promise((resolve, reject) => {
      const mysqlConnection = mysql.createConnection(connectionConfig);
      mysqlConnection.connect((err) => {
        if (err) {
          console.error('Unable to connect to MySQL:', err.message);
          reject(err);
        } else {
          console.log('Successfully connected to MySQL.');
          resolve(mysqlConnection);
        }
      });
    });
  } catch (err) {
    console.error('Error creating MySQL connection:', err);
    throw err;
  }
};

// Get a list of MySQL databases
exports.getMysqlDatabases = function (req, res) {
  const mysqlConfigId = req.query.mysqlConfigId;
  const { host } = req.query;

  if (!mysqlConfigId || !host) {
    return res.status(400).json({ error: 'mysqlConfigId and host are required' });
  }

  exports.createMysqlConnection(mysqlConfigId, host)
    .then(connection => {
      connection.query('SHOW DATABASES;', function (err, rows, fields) {
        connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(connection);

        if (err) {
          console.error('Error fetching databases:', err);
          return res.status(500).json({ error: 'Error fetching databases' });
        }

        if (rows && rows.length > 0) {
          const databases = rows.map(row => row.Database);
          console.log('Databases found:', databases);
          return res.json({ databases });
        } else {
          console.log('No databases found.');
          return res.status(404).json({ error: 'No databases found.' });
        }
      });
    })
    .catch(err => {
      console.error('Error in getMysqlDatabases:', err);
      return res.status(500).json({ error: err.message || 'Error connecting to MySQL server' });
    });
};

// Fetch tables and their columns from a selected MySQL database
exports.getMysqlTables = async function (req, res) {
  const mysqlConfigId = req.query.mysqlConfigId;
  const { host, database } = req.query;

  if (!mysqlConfigId || !host || !database) {
    return res.status(400).json({ error: 'mysqlConfigId, host, and database are required' });
  }

  try {
    // Create MySQL connection with specified database
    const connection = await exports.createMysqlConnection(mysqlConfigId, host, database);

    // First query: Get tables
    connection.query('SHOW TABLES;', function (err, rows, fields) {
      if (err) {
        connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(connection);
        console.error('Error fetching tables:', err);
        return res.status(500).json({ error: 'Error fetching tables' });
      }

      if (!rows || rows.length === 0) {
        connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(connection);
        console.log('No tables found.');
        return res.status(404).json({ error: 'No tables found.' });
      }

      const tableKey = `Tables_in_${database}`;
      const tables = rows.map(row => row[tableKey]);

      // Set up promises for fetching columns
      const columnPromises = tables.map(table => {
        return new Promise((resolve, reject) => {
          const queryStatement = 'SHOW COLUMNS FROM ??;';
          const payload = [table];

          connection.query(queryStatement, payload, function (err, columns, fields) {
            if (err) {
              reject({ table, error: err });
            } else {
              resolve({ tableName: table, columns });
            }
          });
        });
      });

      // Execute all column queries and collect results
      Promise.all(columnPromises)
        .then(tablesWithColumns => {
          connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(connection);
          console.log('Tables and their columns found');
          return res.json({ tables: tablesWithColumns });
        })
        .catch(columnErr => {
          connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(connection);
          console.error('Error fetching columns:', columnErr.error);
          return res.status(500).json({ error: `Error fetching columns for table ${columnErr.table}` });
        });
    });
  } catch (err) {
    console.error('Error in getMysqlTables:', err);
    return res.status(500).json({ error: err.message || 'Error connecting to MySQL server' });
  }
};



//////////////////////////////////////////////////////////////////////////////////
//// --------- CRUD Functions MySQL Credentials into Database  -----------////
//////////////////////////////////////////////////////////////////////////////////




exports.saveMysqlTableAsset = async (req, res) => {
  const connection =
    connectionProvider.mysqlConnectionStringProvider.getMysqlConnection();

  try {
    /* ────── parse & validate ────── */
    const {
      platform,
      host,
      mysqlDatabaseName: databaseName,
      tables = [],
      uploadMode = 'single',
      datasetName = null,
      userDetails = {}
    } = req.body;

    const adminId = userDetails.adminId;
    const organisationId = userDetails.organisationId;

    if (!adminId || !host || !databaseName || !organisationId)
      return res.status(400).json({ message: 'Missing required fields.' });

    if (
      !Array.isArray(tables) ||
      tables.length === 0 ||
      tables.some(t => !t.tableName || typeof t.tableName !== 'string')
    )
      return res.status(400).json({ message: 'At least one valid table entry is required.' });

    if (uploadMode === 'combine' && tables.length > 3)
      return res.status(400).json({ message: 'Only 3 tables are allowed to combine.' });

    /* ────── 1. find mysql_config.id ────── */
    const [cfgRows] = await connection
      .promise()
      .query(
        'SELECT id FROM mysql_config WHERE host = ? AND admin_id = ?',
        [host, adminId]
      );

    if (!cfgRows.length)
      return res.status(404).json({ message: 'No MySQL configuration found.' });

    const mysqlConfigId = cfgRows[0].id;

    /* ────── 2. weed out duplicates ────── */
    const names = tables.map(t => t.tableName.trim());
    const inClause = names.map(() => '?').join(',');
    const [dupRows] = await connection.promise().query(
      `SELECT table_name FROM mysql_table_asset
         WHERE admin_id = ?
           AND mysql_config_id = ?
           AND database_name  = ?
           AND table_name IN (${inClause})`,
      [adminId, mysqlConfigId, databaseName, ...names]
    );

    const duplicates = dupRows.map(r => r.table_name);
    const toInsert = tables.filter(t => !duplicates.includes(t.tableName));

    if (!toInsert.length)
      return res.status(400).json({ message: 'Dataset already exists.' });

    /* ────── 3. bulk insert child rows ────── */
    const insertSql = `
      INSERT INTO mysql_table_asset
        (admin_id, org_id, mysql_config_id, platform,
         database_name, table_name, table_description, asset_uuid)
      VALUES ?
    `;

    const rows = [];
    const uuidBucket = [];

    toInsert.forEach(t => {
      const uid = uuidv4();
      uuidBucket.push(uid);
      rows.push([
        adminId,
        organisationId,
        mysqlConfigId,
        platform,
        databaseName,
        t.tableName.trim(),
        t.tableDescription || null,
        uid
      ]);
    });

    await connection.promise().query(insertSql, [rows]);

    /* ────── 4. combine-mode processing ────── */
    let combinedAssetId = null;

    if (uploadMode === 'combine') {
      /* 4-a. collect fresh IDs */
      const placeholders = uuidBucket.map(() => '?').join(',');
      const [assetRows] = await connection.promise().query(
        `SELECT id FROM mysql_table_asset WHERE asset_uuid IN (${placeholders})`,
        uuidBucket
      );
      const tableAssetIds = assetRows.map(r => r.id);      // [int,int,int]

      /* 4-b. create combined wrapper */
      const [comboRes] = await connection.promise().query(
        `INSERT INTO combined_table_asset (name, asset_id, platform)
         VALUES (?, ?, ?)`,
        [
          datasetName || tableAssetIds.join('_'),
          JSON.stringify(tableAssetIds),
          platform
        ]
      );
      combinedAssetId = comboRes.insertId;

      /* 4-c. back-fill child references */
      const idPlaceholders = tableAssetIds.map(() => '?').join(',');
      await connection.promise().query(
        `UPDATE mysql_table_asset
            SET combined_asset_id = ?
          WHERE id IN (${idPlaceholders})`,
        [combinedAssetId, ...tableAssetIds]
      );
    }

    /* ────── 5. respond ────── */
    res.json({
      message: 'MySQL tables saved successfully',
      inserted: rows.length,
      skipped: duplicates.length,
      combinedAssetId
    });
  } catch (err) {
    console.error('MySQL SAVE error:', err);
    res.status(500).json({ message: 'Internal Server Error' });
  } finally {
    connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(connection);
  }
};

exports.updateMysqlTableAsset = async function (req, res) {
  const connection =
    connectionProvider.mysqlConnectionStringProvider.getMysqlConnection();

  try {
    const {
      id,
      mysqlDatabaseName: databaseName,
      mysqlTableName: tableName,
      tableDescription,
      datasetName = null,
      uploadMode = 'single',
      userDetails = {}
    } = req.body;

    const adminId = userDetails.adminId;

    if (!id || !adminId)
      return res.status(400).json({ message: 'Missing id or adminId.' });
    if (!databaseName || !tableName)
      return res.status(400).json({ message: 'Missing database or table name.' });

    /* ────── 1. verify ownership ────── */
    const [[ownRow]] = await connection.promise().query(
      'SELECT combined_asset_id FROM mysql_table_asset WHERE id = ? AND admin_id = ?',
      [id, adminId]
    );
    if (!ownRow)
      return res.status(404).json({ message: 'MySQL table asset not found.' });

    /* ────── 2. update the child row ────── */
    const updSql = `
      UPDATE mysql_table_asset
         SET database_name    = ?,
             table_name       = ?,
             table_description= ?
       WHERE id = ? AND admin_id = ?
    `;
    await connection.promise().query(
      updSql,
      [databaseName.trim(), tableName.trim(), tableDescription || null, id, adminId]
    );

    /* ────── 3. rename combined wrapper if requested ────── */
    if (uploadMode === 'combine' && datasetName?.trim() && ownRow.combined_asset_id) {
      await connection.promise().query(
        'UPDATE combined_table_asset SET name = ? WHERE id = ?',
        [datasetName.trim(), ownRow.combined_asset_id]
      );
    }

    res.json({ message: 'MySQL table asset updated successfully.' });
  } catch (err) {
    console.error('MySQL UPDATE error:', err);
    res.status(500).json({ message: 'Internal Server Error' });
  } finally {
    connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(connection);
  }
};

exports.deleteMysqlTableAsset = async function (req, res) {
  const connection =
    connectionProvider.mysqlConnectionStringProvider.getMysqlConnection();

  try {
    const { id, userDetails = {} } = req.body;
    const adminId = userDetails.adminId;

    if (!id) return res.status(400).json({ message: 'ID is required for deletion.' });
    if (!adminId) return res.status(400).json({ message: 'Admin ID is required.' });

    /* ────── 1. fetch ownership & combined relation ────── */
    const [[row]] = await connection.promise().query(
      'SELECT admin_id, combined_asset_id FROM mysql_table_asset WHERE id = ?',
      [id]
    );

    if (!row)
      return res.status(404).json({ message: 'MySQL table asset not found.' });
    if (row.admin_id !== adminId)
      return res.status(403).json({ message: 'Permission denied.' });

    const comboId = row.combined_asset_id;

    /* ────── 2. delete the child row ────── */
    await connection.promise().query(
      'DELETE FROM mysql_table_asset WHERE id = ?',
      [id]
    );

    /* ────── 3. maintain combined wrapper (if any) ────── */
    if (comboId) {
      const [[combo]] = await connection.promise().query(
        'SELECT asset_id FROM combined_table_asset WHERE id = ?',
        [comboId]
      );
      if (combo) {
        let arr = JSON.parse(combo.asset_id || '[]').map(Number);
        arr = arr.filter(n => n !== Number(id));

        if (arr.length === 0) {
          /* remove wrapper if empty */
          await connection.promise().query(
            'DELETE FROM combined_table_asset WHERE id = ?',
            [comboId]
          );
        } else {
          await connection.promise().query(
            'UPDATE combined_table_asset SET asset_id = ? WHERE id = ?',
            [JSON.stringify(arr), comboId]
          );
        }
      }
    }

    res.status(200).json({ message: 'MySQL table asset deleted successfully', id });
  } catch (err) {
    console.error('MySQL DELETE error:', err);
    res.status(500).json({ message: 'Internal Server Error' });
  } finally {
    connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(connection);
  }
};


////////////////////////////////////////////////////////////////
//// --------- MsSQL Configration functions -----------//////
////////////////////////////////////////////////////////////////


// ──────────────────────────────────
// 1️⃣  READ  – fetch by admin_id
// ──────────────────────────────────
exports.getMssqlConfigById = async function (req, res) {
  const connection = connectionProvider.mysqlConnectionStringProvider.getMysqlConnection();
  const { adminId } = req.body.userDetails;                         // ← coming from your auth middleware

  const sql   = 'SELECT * FROM mssql_config WHERE admin_id = ?';
  const parms = [adminId];

  connection.query(sql, parms, (err, rows) => {
    if (err) {
      res.status(500).send('Internal Server Error');
    } else if (rows.length === 0) {
      res.status(404).send('MSSQL configuration not found');
    } else {
      res.json({ mssqlConfig: rows });
    }
    connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(connection);
  });
};

// ──────────────────────────────────
// 2️⃣  CREATE – insert new record
// ──────────────────────────────────
exports.saveMssqlConfiguration = async function (req, res) {
  const connection = connectionProvider.mysqlConnectionStringProvider.getMysqlConnection();
  const { adminId, organisationId } = req.body.userDetails;

  const sql = `
    INSERT INTO mssql_config
      (admin_id, org_id, username, password, server_name, created_at)
    VALUES (?, ?, ?, ?, ?, NOW())
  `;

  const parms = [
    adminId,
    organisationId,
    req.body.username.trim(),
    req.body.password.trim(),
    req.body.serverName.trim()
  ];

  connection.query(sql, parms, (err, rows) => {
    if (err) {
      // UNIQUE(server_name) recommended in the DDL
      if (err.code === 'ER_DUP_ENTRY' && err.sqlMessage.includes('server_name')) {
        res.status(409).json({ error: 'Server name already exists. Choose a different one.' });
      } else {
        console.error('DB error:', err);
        res.status(500).json({ error: 'Internal Server Error' });
      }
    } else {
      res.json({ message: 'MSSQL configuration saved successfully', data: rows });
    }
    connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(connection);
  });
};

// ──────────────────────────────────
// 3️⃣  UPDATE – change username/pw/server
// ──────────────────────────────────
exports.updateMssqlConfiguration = async function (req, res) {
  const connection = connectionProvider.mysqlConnectionStringProvider.getMysqlConnection();

  try {
    const adminId  = req.body.userDetails.adminId;
    const configId = req.body.configId;            // must be supplied by client
    const username = req.body.username.trim();
    const password = req.body.password.trim();
    const server   = req.body.serverName.trim();

    // ── Step-1: guard against duplicate server_name in **other** rows
    const dupCheckSQL   = 'SELECT id FROM mssql_config WHERE server_name = ? AND id != ?';
    const dupCheckParms = [server, configId];

    connection.query(dupCheckSQL, dupCheckParms, (dupErr, dupRows) => {
      if (dupErr) {
        console.error('DB error (dup-check):', dupErr);
        res.status(500).json({ error: 'Internal Server Error' });
        return connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(connection);
      }
      if (dupRows.length > 0) {
        res.status(409).json({ error: 'Server name already exists. Choose a different one.' });
        return connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(connection);
      }

      // ── Step-2: perform the UPDATE
      const upSQL = `
        UPDATE mssql_config
        SET username = ?, password = ?, server_name = ?, last_updated_at = NOW()
        WHERE admin_id = ? AND id = ?
      `;
      const upParms = [username, password, server, adminId, configId];

      connection.query(upSQL, upParms, (upErr, upResult) => {
        if (upErr) {
          console.error('DB error (update):', upErr);
          res.status(500).json({ error: 'Internal Server Error' });
        } else if (upResult.affectedRows === 0) {
          res.status(404).json({ error: 'MSSQL configuration not found' });
        } else {
          res.json({ message: 'MSSQL configuration updated successfully' });
        }
        connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(connection);
      });
    });
  } catch (ex) {
    console.error('Unexpected error:', ex);
    res.status(500).json({ error: 'Internal Server Error' });
    connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(connection);
  }
};

// ──────────────────────────────────
// 4️⃣  DELETE – by admin & server_name
// ──────────────────────────────────
exports.deleteMssqlConfiguration = async function (req, res) {
  const connection = connectionProvider.mysqlConnectionStringProvider.getMysqlConnection();
  const adminId    = req.body.userDetails.adminId;
  const serverName = req.body.serverName;

  if (!serverName) {
    res.status(400).json({ error: 'Server name is required' });
    return;
  }

  const sql   = 'DELETE FROM mssql_config WHERE admin_id = ? AND server_name = ?';
  const parms = [adminId, serverName.trim()];

  connection.query(sql, parms, (err, result) => {
    if (err) {
      console.error('DB error:', err);
      res.status(500).json({ error: 'Internal Server Error' });
    } else if (result.affectedRows === 0) {
      res.status(404).json({ error: 'MSSQL configuration not found' });
    } else {
      res.json({ message: 'MSSQL configuration deleted successfully' });
    }
    connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(connection);
  });
};



/**
 * Helper 1: Get Domo credentials from MySQL based on adminId
 */
async function getDomoCredentials(dashboardId) {
  return new Promise((resolve, reject) => {
    const connection = connectionProvider.mysqlConnectionStringProvider.getMysqlConnection();
    const query = `
      SELECT ci.admin_client_id, ci.admin_client_secret from client_info ci
      INNER JOIN dashboard_info di ON di.admin_id = ci.admin_id
      WHERE di.id = ?
    `;
    const payload = [dashboardId];

    connection.query(query, payload, (err, rows) => {
      connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(connection);

      if (err) {
        return reject(err);
      }
      if (rows && rows.length > 0) {
        return resolve(rows[0]);
      }
      return reject(new Error(`No Domo credentials found for adminId=${dashboardId}`));
    });
  });
}

/**
 * Helper 2: Get the Domo Access Token using fetched credentials
 */
async function getDomoAccessToken(dashboardId) {
  try {
    const { admin_client_id, admin_client_secret } = await getDomoCredentials(dashboardId);

    const response = await axios.post('https://api.domo.com/oauth/token', null, {
      params: {
        grant_type: 'client_credentials',
        scope: 'data'
      },
      auth: {
        username: admin_client_id,
        password: admin_client_secret
      }
    });

    return response.data.access_token;
  } catch (err) {
    console.error('Error getting Domo access token:', err.response?.data || err.message);
    throw err;
  }
}



/**
 * Helper 3: Find the datasetId by joining dashboard_info and dashboard_and_asset_info
 *           - We assume di.admin_id = adminId
 */

async function getDomoDatasetId(dashboardId) {
  return new Promise((resolve, reject) => {
    const connection =
      connectionProvider.mysqlConnectionStringProvider.getMysqlConnection();

    const query = `
      SELECT
        dataset_id,
        query_prompt,
        summary_prompt,
        graph_prompt
      FROM dashboard_and_asset_info
      WHERE dashboard_info_id = ?
    `;
    const payload = [dashboardId];

    connection.query(query, payload, (err, rows) => {
      connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
        connection
      );

      if (err) {
        return reject(err);
      }
      if (rows && rows.length > 0) {
        return resolve({
          datasetId: rows[0].dataset_id,
          queryPrompt: rows[0].query_prompt,
          summaryPrompt: rows[0].summary_prompt,
          graphPrompt: rows[0].graph_prompt,
        });
      }
      return reject(
        new Error(`No dataset found for dashboardId=${dashboardId}`)
      );
    });
  });
}


/**
 * Main Function: Fetch Domo Dataset for a specific adminId
 * This is set up to work as an Express route handler:
 *   app.post('/fetchDomoDataset', usersDao.fetchDomoDatasetForUser);
 */
exports.fetchDomoDatasetForUser = async function (req, res) {
  try {
    // 1) Extract adminId from request body
    const adminId = req.body.userDetails.adminId;
    const dashboardId = req.body.dashboardId
    if (!adminId) {
      return res.status(400).json({ error: 'adminId not provided in request body' });
    }

    // 2) Get the Domo access token for this admin
    const token = await getDomoAccessToken(dashboardId);

    // 3) Get the dataset ID for this admin
    const { datasetId, description } = await getDomoDatasetId(dashboardId);

    // 4) Query the Domo API for CSV data
    const response = await axios.get(
      `https://api.domo.com/v1/datasets/${datasetId}/data?includeHeader=true`,
      {
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: 'text/csv'
        },
        responseType: 'text'  // ensures we get back a text string
      }
    );

    // 5) Parse the CSV string using XLSX
    const csvString = response.data; // This is the raw CSV text
    // Step A: Convert CSV string to a workbook
    const workbook = XLSX.read(csvString, { type: 'string' });

    // Step B: Get the first sheet name
    const firstSheetName = workbook.SheetNames[0];

    // Step C: Grab the worksheet object
    const worksheet = workbook.Sheets[firstSheetName];

    // Step D: Convert the sheet to JSON
    // `defval: ''` fills empty cells with an empty string
    const jsonData = XLSX.utils.sheet_to_json(worksheet, { defval: '' });

    // 6) Send back the JSON data
    return res.json({ data: jsonData });
  } catch (err) {
    console.error('Error fetching Domo dataset:', err.response?.data || err.message);
    return res.status(500).json({ error: err.message });
  }
};


/**
 * Fetch the “bridge” row for a dashboard and return generic asset-level metadata.
 * ────────────────────────────────────────────────────────────────────────────
 *  • Does NOT care which platform the asset lives on.
 *  • Leaves the connection open only for the duration of the query.
 *  • Normalises column names to camelCase.
 */


exports.getDashboardAssetInfo = function (req, res) {
  const dashboardId = req.params.dashboardId;

  console.log("Received dashboardId:", dashboardId); // DEBUG

  if (!dashboardId) {
    return res.status(400).json({ error: 'dashboardId is required in URL' });
  }

  const conn =
    connectionProvider.mysqlConnectionStringProvider.getMysqlConnection();

  const sql = `
    SELECT  asset_id AS assetId,
            platform AS assetPlatform      
    FROM    dashboard_and_asset_info
    WHERE   dashboard_info_id = ?
    LIMIT 1`;

  console.log("Executing SQL with dashboardId:", dashboardId); // DEBUG

  conn.query(sql, [dashboardId], (err, rows) => {
    connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(conn);

    if (err) {
      console.error('getDashboardAssetInfo:', err);
      return res.status(500).json({ error: 'Internal Server Error' });
    }

    console.log("Query results:", rows); // DEBUG
    console.log("Number of rows found:", rows.length); // DEBUG

    if (!rows.length) {
      console.log(`No records found for dashboardId: ${dashboardId}`); // DEBUG
      return res
        .status(404)
        .json({ error: `No asset linked to dashboardId=${dashboardId}` });
    }

    console.log("Returning data:", rows[0]); // DEBUG
    // Success
    return res.json(rows[0]);   // e.g. { assetId: 42, assetPlatform: 'Snowflake' }
  });
};


// async function getAssetMetadata(dashboardId) {
//   return new Promise((resolve, reject) => {
//     const connection =
//       connectionProvider.mysqlConnectionStringProvider.getMysqlConnection();

//     const sql = `
//       SELECT asset_id     AS assetId,
//              platform,
//              query_prompt   AS queryPrompt,
//              summary_prompt AS summaryPrompt,
//              graph_prompt   AS graphPrompt
//       FROM   dashboard_and_asset_info
//       WHERE  dashboard_info_id = ?`;

//     connection.query(sql, [dashboardId], (err, rows) => {
//       connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(connection);

//       if (err) return reject(err);
//       if (!rows.length)
//         return reject(new Error(`No asset linked to dashboardId=${dashboardId}`));

//       /* ▲ return ALL rows, plus a convenience header built from row[0] */
//       const head = rows[0];
//       // const assetIds = rows.map(r => r.assetId);        // [20,23,24]
//       const assetIds = rows.flatMap(row => row.assetId)
//       return resolve({
//         assetIds,                                        // ▲
//         platform: head.platform,
//         queryPrompt: head.queryPrompt,
//         summaryPrompt: head.summaryPrompt,
//         graphPrompt: head.graphPrompt
//       });
//     });
//   });
// }


/* ─── NEW: universal ID normaliser ───────────────────────────── */
function normaliseIdArray(input) {
  // turn null/undefined → []
  if (input == null) return [];

  // wrap scalars so that we always deal with an array
  let arr = Array.isArray(input) ? input : [input];

  // unwrap accidental nesting like [[50,51,52]]
  if (arr.length === 1 && Array.isArray(arr[0])) arr = arr[0];

  // special-case a single CSV string e.g. "[50, 51, 52]" or "50,51,52"
  if (arr.length === 1 && typeof arr[0] === 'string') {
    const csv = arr[0].replace(/[\[\]\s]/g, '');   // strip [ ] and spaces
    if (csv.includes(',')) arr = csv.split(',');
  }

  // cast to numbers and drop junk
  return arr.map(Number).filter(Boolean);
}

/* ─── string-safe array normaliser ──────────────────────────── */
/*   • wraps scalars → array                                     */
/*   • unwraps accidental [[…]] nesting                          */
/*   • removes null / undefined / ""                             */
function normaliseFlatArray(input) {
  if (input == null) return [];

  let arr = Array.isArray(input) ? input : [input];

  // unwrap [[…]]
  if (arr.length === 1 && Array.isArray(arr[0])) arr = arr[0];

  return arr.filter(v => v != null && v !== '');
}


async function getAssetMetadata(dashboardId) {
  return new Promise((resolve, reject) => {
    const connection =
      connectionProvider.mysqlConnectionStringProvider.getMysqlConnection();

    const sql = `
      SELECT asset_id     AS assetId,
             platform,
             query_prompt   AS queryPrompt,
             summary_prompt AS summaryPrompt,
             graph_prompt   AS graphPrompt
      FROM   dashboard_and_asset_info
      WHERE  dashboard_info_id = ?`;

    connection.query(sql, [dashboardId], (err, rows) => {
      connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(connection);

      if (err) return reject(err);
      if (!rows.length)
        return reject(new Error(`No asset linked to dashboardId=${dashboardId}`));

      const head = rows[0];

      // Parse the asset_id if it's stored as JSON string
      let assetIds = normaliseIdArray(head.assetId);
      if (typeof head.assetId === 'string') {
        try {
          assetIds = JSON.parse(head.assetId);
        } catch (e) {
          // If it's not valid JSON, treat as single ID
          assetIds = [head.assetId];
        }
      } else if (Array.isArray(head.assetId)) {
        assetIds = head.assetId;
      } else {
        assetIds = [head.assetId];
      }

      // Ensure it's a flat array
      // if (Array.isArray(assetIds) && assetIds.length === 1 && Array.isArray(assetIds[0])) {
      //   assetIds = assetIds[0];
      // }


      return resolve({
        assetIds,
        platform: head.platform,
        queryPrompt: head.queryPrompt,
        summaryPrompt: head.summaryPrompt,
        graphPrompt: head.graphPrompt
      });
    });
  });
}

/**
 * ──────────────────────────────────────────────────────────────────────
 *  applyColumnFormatting v3 – score-driven semantic labeller
 *     • avoids `$` on   total_orders / total_returns / order_count
 *     • keeps `$`   on  total_refund_amount / total_spent / budget_spent
 *     • handles snake_case, kebab-case, camelCase, spaces
 *     • percentage / date / number logic intact
 *     • FIXED: contextual date detection to prevent sales/revenue misclassification
 * ──────────────────────────────────────────────────────────────────────
 */
const applyColumnFormatting = (columns = []) => {
  if (!Array.isArray(columns) || columns.length === 0) return columns;

  /*─────────────────────────── 0. TOKEN BANKS ───────────────────────────*/

  // critical "never format" signals
  const dateWords = new Set([
    'date', 'time', 'timestamp', 'datetime', 'year', 'month', 'day', 'week', 'quarter',
    'hour', 'minute', 'second', 'created', 'updated', 'modified', 'expires', 'expiry',
    'born', 'birth', 'due', 'deadline', 'start', 'end', 'begin', 'finish'
  ]);
  const dateRegex = /\b(created|updated|modified|deleted|inserted|start|end|birth|due|expiry)(_|-|\s)?(at|on|date|time)\b|\b\d{4}\b|(?:^|[^a-z])q[1-4](?:[^a-z]|$)/i;

  /*  money "cores" → strong +2 points                                     */
  const moneyCore = new Set([
    'amount', 'price', 'cost', 'fee', 'charge', 'payment', 'paid', 'payable',
    'salary', 'wage', 'income', 'expense', 'budget', 'commission', 'invoice',
    'billing', 'loan', 'credit', 'debit', 'balance', 'capital', 'investment',
    'dividend', 'bonus', 'refund', 'refunded', 'payout', 'spent', 'spending',
    'sales', 'revenue', 'profit', 'margin', 'earnings', 'net', 'gross'
  ]);

  /*  money "modifiers" → weak +1 point                                    */
  const moneyWeak = new Set(['total', 'sum', 'avg', 'average', 'target', 'forecast']);

  /*  pure-count words → −2 points when no money cores around              */
  const countWords = new Set([
    'count', 'qty', 'quantity', 'number', 'volume', 'orders', 'order', 'returns',
    'return', 'transactions', 'users', 'customers', 'views', 'clicks', 'downloads',
    'items', 'units', 'records', 'entries', 'requests', 'responses', 'sessions',
    'visits', 'errors', 'followers', 'subscribers', 'stock', 'inventory', 'cases',
    'tests', 'patients', 'people', 'persons', 'employees', 'staff', 'id', 'code'
  ]);

  /*  non-money units (time/distance etc.) → −3 points                     */
  const nonMoneyUnits = new Set([
    'time', 'hours', 'hour', 'minutes', 'minute', 'seconds', 'second', 'days', 'day',
    'weeks', 'week', 'months', 'month', 'distance', 'meter', 'meters', 'mile', 'miles'
  ]);

  /*  percentage tell-tales                                                */
  const percentWords = new Set(['percent', 'percentage', 'pct', 'ratio', 'share', 'rate']);
  const percentRegex = /%/;

  /*──────────────────────── 1. TOKENISER (snake, kebab, camel) ─────────────────*/

  const tokenize = (raw) =>
    raw
      .replace(/([a-z0-9])([A-Z])/g, '$1 $2')   // camelCase → spaces
      .replace(/[_\-\/]+/g, ' ')                // snake / kebab → spaces
      .toLowerCase()
      .split(/\s+/)
      .filter(Boolean);

  /*──────────────────────── 2. DETECTORS ─────────────────────────────────*/

  const isDate = (name) => {
    const tokens = tokenize(name);
    const hasYear = tokens.includes('year');
    const hasSalesContext = tokens.some(t => moneyCore.has(t));

    // If it has 'year' but also sales context, it's probably not a date column
    if (hasYear && hasSalesContext) return false;

    return tokens.some(t => dateWords.has(t)) || dateRegex.test(name);
  };

  const isPercentage = (name) => {
    const tokens = tokenize(name);
    if (tokens.some(t => percentWords.has(t))) return true;
    if (percentRegex.test(name)) return true;        // literal "%"
    // names ending in _rate or _ratio are usually %
    return /(?:^|[^a-z])(rate|ratio|pct)(?:[^a-z]|$)/i.test(name);
  };

  const moneyScore = (name) => {
    const tokens = tokenize(name);
    let score = 0;

    tokens.forEach(t => {
      if (moneyCore.has(t)) score += 2;
      else if (moneyWeak.has(t)) score += 1;
      else if (countWords.has(t)) score -= 2;
      else if (nonMoneyUnits.has(t)) score -= 3;
    });

    // if "time spent" → 0 (not money)
    if (tokens.includes('time') && tokens.includes('spent') && score < 4) score = 0;

    return score;
  };

  const isMoney = (name) =>
    !isPercentage(name) && moneyScore(name) >= 2;

  const isNumber = (name) => {
    if (isMoney(name) || isPercentage(name) || isDate(name)) return false;
    const tokens = tokenize(name);
    return tokens.some(t => countWords.has(t) || moneyWeak.has(t));
  };

  const precisionFor = (name) => {
    if (isPercentage(name)) return 1;
    if (isMoney(name)) return 2;
    if (/\brate|ratio|index|factor\b/i.test(name)) return 4;
    return 0;
  };

  /*──────────────────────── 3. MAIN LOOP ─────────────────────────────────*/

  return columns.map(col => {
    const { name } = col;

    if (isDate(name)) return col;                                         // untouched
    if (isPercentage(name)) return { ...col, format: '%', precision: precisionFor(name) };
    if (isMoney(name)) return { ...col, format: '$', precision: precisionFor(name) };
    if (isNumber(name)) return { ...col, format: 'number', precision: precisionFor(name) };

    return col;   // fallback – leave unknowns alone
  });
};

/* ================================================================== */
/*  Shared Text→SQL Resilience Helpers                                */
/*  Used by: Snowflake, MySQL, Excel/SQLite                           */
/* ================================================================== */

/* Escape single quotes for safe string literal insertion. */
function safeSQLString(s) {
  return String(s).replace(/'/g, "''");
}

/* Escape regex metachars. */
function escapeRegExp(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/* Heuristic: is token likely a code/ID (vs free-text name)? */
function isLikelyCodeToken(tok) {
  const t = tok.trim();
  if (!t) return false;
  if (/\s/.test(t)) return false;
  if (t.length > 32) return false;
  if (/[0-9]/.test(t)) return true;           // any digit = code-ish
  if (t === t.toUpperCase() && t.length <= 10) return true; // short ALLCAPS
  return false;
}

/* Pull code-like tokens out of free text. */
function extractLikelyCodeTokens(text) {
  const out = new Set();
  const re = /\b[a-z0-9][a-z0-9-_]*\b/gi;
  let m;
  while ((m = re.exec(text || '')) !== null) {
    const tok = m[0];
    if (isLikelyCodeToken(tok)) out.add(tok.toUpperCase());
  }
  return Array.from(out);
}

/* Gather candidate *name* columns from a schemaMap {tbl:{columns:[...]}}. */
function getLikelyNameColumns(schemaMap) {
  const arr = [];
  const pat = /(NAME|ACCOUNT|CUSTOMER|COMPANY|REP|SELLER|VENDOR)/i;
  for (const [tbl, meta] of Object.entries(schemaMap || {})) {
    (meta.columns || []).forEach(c => {
      if (pat.test(c.column_name)) arr.push({ tbl, col: c.column_name });
    });
  }
  return arr;
}

/* Heuristically find first table token after FROM. (Uppercased.) */
function detectPrimaryTableFromSQL(sql) {
  const m = /\bFROM\s+([A-Z0-9_."`]+)/i.exec(sql || '');
  if (!m) return null;
  return m[1].replace(/["`]/g, '').split('.')[0].toUpperCase();
}

/* Get name columns (array of col names) for a given table (uppercased). */
function getNameColsForTable(tblUpper, schemaMap) {
  let found;
  for (const [tbl, meta] of Object.entries(schemaMap || {})) {
    if (tbl.toUpperCase() === tblUpper) {
      found = meta;
      break;
    }
  }
  if (!found) return [];
  const pat = /(NAME|ACCOUNT|CUSTOMER|COMPANY|REP|SELLER|VENDOR)/i;
  return (found.columns || [])
    .filter(c => pat.test(c.column_name))
    .map(c => c.column_name);
}

/* Build a dialect-aware OR predicate for name columns. */
function buildNameOrPredicate(cols, lit, dialect /* 'snowflake'|'mysql'|'sqlite' */) {
  if (!cols?.length) return null;
  const esc = safeSQLString(lit);
  switch ((dialect || '').toLowerCase()) {
    case 'snowflake':
      return '(' + cols.map(c => `${c} ILIKE '%${esc}%'`).join(' OR ') + ')';
    case 'mysql':
      // Use LOWER() to enforce case-ins. Backticks optional; we assume bare names are safe.
      return '(' + cols.map(c => `LOWER(${c}) LIKE '%${esc.toLowerCase()}%'`).join(' OR ') + ')';
    case 'sqlite':
    case 'excel':
      // SQLite LIKE is case-ins for ASCII; ensure by UPPER wrap.
      return '(' + cols.map(c => `UPPER(${c}) LIKE UPPER('%${esc}%')`).join(' OR ') + ')';
    default:
      return '(' + cols.map(c => `${c} LIKE '%${esc}%'`).join(' OR ') + ')';
  }
}

/* ------------------------------------------------------------------ */
/*  Zero-row relax pipelines (dialect-specific)                       */
/*  Each returns { rows, sql, stage, reason } or null.                 */
/*  Executors are injected so we don't re-implement DB wrappers.       */
/* ------------------------------------------------------------------ */

/**
 * Snowflake relax pipeline.
 * executor(sql) -> Promise<rows[]>
 */
async function relaxOnZeroRowsSnowflake({ sql, schemaMap, executor }) {
  console.log('RELAX (SNOWFLAKE): start.');
  // collect equality preds col='lit'
  const eqs = [];
  const reEq = /([A-Z_][A-Z0-9_$]*)\s*=\s*'([^']*)'/gi;
  let m;
  while ((m = reEq.exec(sql)) !== null) eqs.push({ col: m[1], lit: m[2] });
  console.log('RELAX (SNOWFLAKE): eq preds →', eqs);

  if (!eqs.length) {
    console.log('RELAX (SNOWFLAKE): no eq preds; abort.');
    return null;
  }

  const primaryTable = detectPrimaryTableFromSQL(sql);
  console.log('RELAX (SNOWFLAKE): primary table →', primaryTable);
  const nameCols = primaryTable ? getNameColsForTable(primaryTable, schemaMap) : [];
  console.log('RELAX (SNOWFLAKE): name cols →', nameCols);

  /* STAGE1: code tokens to UPPER() = UPPER() */
  let s1 = sql, changed1 = false;
  eqs.forEach(({ col, lit }) => {
    if (isLikelyCodeToken(lit)) {
      const rx = new RegExp(`\\b${escapeRegExp(col)}\\s*=\\s*'${escapeRegExp(lit)}'`, 'gi');
      const rep = `UPPER(${col}) = UPPER('${safeSQLString(lit)}')`;
      if (rx.test(s1)) {
        s1 = s1.replace(rx, rep);
        changed1 = true;
      }
    }
  });
  if (changed1) {
    console.log('RELAX (SNOWFLAKE) STAGE1 SQL →', s1);
    try {
      const r1 = await executor(s1);
      console.log('RELAX STAGE1 ROWS →', r1.length);
      if (r1.length) return { rows: r1, sql: s1, stage: 'STAGE1_UPPER_EQ', reason: 'case-insensitive code match' };
    } catch (e) {
      console.warn('RELAX STAGE1 error:', e.message);
    }
  }

  /* STAGE2: name-likes to ILIKE '%lit%' */
  let s2 = sql, changed2 = false;
  eqs.forEach(({ col, lit }) => {
    if (!isLikelyCodeToken(lit)) {
      const rx = new RegExp(`\\b${escapeRegExp(col)}\\s*=\\s*'${escapeRegExp(lit)}'`, 'gi');
      const rep = `${col} ILIKE '%${safeSQLString(lit)}%'`;
      if (rx.test(s2)) {
        s2 = s2.replace(rx, rep);
        changed2 = true;
      }
    }
  });
  if (changed2) {
    console.log('RELAX (SNOWFLAKE) STAGE2 SQL →', s2);
    try {
      const r2 = await executor(s2);
      console.log('RELAX STAGE2 ROWS →', r2.length);
      if (r2.length) return { rows: r2, sql: s2, stage: 'STAGE2_ILIKE', reason: 'partial name match' };
    } catch (e) {
      console.warn('RELAX STAGE2 error:', e.message);
    }
  }

  /* STAGE3: expand first name literal across all name cols */
  if (primaryTable && nameCols.length) {
    const nameLits = eqs.filter(({ lit }) => !isLikelyCodeToken(lit));
    if (nameLits.length) {
      const lit0 = nameLits[0].lit;
      const orExpr = buildNameOrPredicate(nameCols, lit0, 'snowflake');
      const rx0 = new RegExp(`\\b${escapeRegExp(nameLits[0].col)}\\s*=\\s*'${escapeRegExp(lit0)}'`, 'i');
      let s3 = sql;
      if (rx0.test(s3)) {
        s3 = s3.replace(rx0, orExpr);
        console.log('RELAX (SNOWFLAKE) STAGE3 SQL →', s3);
        try {
          const r3 = await executor(s3);
          console.log('RELAX STAGE3 ROWS →', r3.length);
          if (r3.length) return { rows: r3, sql: s3, stage: 'STAGE3_NAME_OR', reason: 'broaden name across columns' };
        } catch (e) {
          console.warn('RELAX STAGE3 error:', e.message);
        }
      }
    }
  }

  /* STAGE4: fuzzy editdistance (Snowflake func EDITDISTANCE) */
  if (primaryTable && eqs.length === 1) {
    const { col: col0, lit: lit0 } = eqs[0];
    const esc = safeSQLString(lit0);
    const isCode = isLikelyCodeToken(lit0);
    let fuzzyLitSQL;
    if (isCode) {
      fuzzyLitSQL = `(SELECT DISTINCT ${col0} FROM ${primaryTable} WHERE EDITDISTANCE(UPPER(${col0}), UPPER('${esc}')) <= 2 ORDER BY EDITDISTANCE(UPPER(${col0}), UPPER('${esc}')) LIMIT 1)`;
    } else {
      const candidateCols = nameCols.length ? nameCols : [col0];
      const unionParts = candidateCols.map(c =>
        `SELECT ${c} AS VAL, EDITDISTANCE(UPPER(${c}), UPPER('${esc}')) AS DIST FROM ${primaryTable}`
      );
      fuzzyLitSQL = `(SELECT VAL FROM (${unionParts.join(' UNION ALL ')}) ORDER BY DIST LIMIT 1)`;
    }
    const rxF = new RegExp(`\\b${escapeRegExp(col0)}\\s*=\\s*'${escapeRegExp(lit0)}'`, 'i');
    let s4 = sql;
    if (rxF.test(s4)) {
      s4 = s4.replace(rxF, `${col0} = ${fuzzyLitSQL}`);
      console.log('RELAX (SNOWFLAKE) STAGE4 SQL →', s4);
      try {
        const r4 = await executor(s4);
        console.log('RELAX STAGE4 ROWS →', r4.length);
        if (r4.length) return { rows: r4, sql: s4, stage: 'STAGE4_FUZZY', reason: 'fuzzy editdistance match' };
      } catch (e) {
        console.warn('RELAX STAGE4 error:', e.message);
      }
    }
  }

  console.log('RELAX (SNOWFLAKE): no recovery.');
  return null;
}

/**
 * MySQL relax pipeline (no built-in editdistance by default; omit STAGE4).
 * executor(sql) -> Promise<rows[]>
 */
async function relaxOnZeroRowsMysql({ sql, schemaMap, executor }) {
  console.log('RELAX (MYSQL): start.');
  const eqs = [];
  const reEq = /`?([A-Z_][A-Z0-9_$]*)`?\s*=\s*'([^']*)'/gi;
  let m;
  while ((m = reEq.exec(sql)) !== null) eqs.push({ col: m[1], lit: m[2] });
  console.log('RELAX (MYSQL): eq preds →', eqs);
  if (!eqs.length) return null;

  const primaryTable = detectPrimaryTableFromSQL(sql);
  console.log('RELAX (MYSQL): primary table →', primaryTable);
  const nameCols = primaryTable ? getNameColsForTable(primaryTable, schemaMap) : [];
  console.log('RELAX (MYSQL): name cols →', nameCols);

  // STAGE1: code tokens to UPPER() eq
  let s1 = sql, changed1 = false;
  eqs.forEach(({ col, lit }) => {
    if (isLikelyCodeToken(lit)) {
      const rx = new RegExp(`\\b\`?${escapeRegExp(col)}\`?\\s*=\\s*'${escapeRegExp(lit)}'`, 'gi');
      const rep = `UPPER(${col}) = UPPER('${safeSQLString(lit)}')`;
      if (rx.test(s1)) { s1 = s1.replace(rx, rep); changed1 = true; }
    }
  });
  if (changed1) {
    console.log('RELAX (MYSQL) STAGE1 SQL →', s1);
    try {
      const r1 = await executor(s1);
      console.log('RELAX STAGE1 ROWS →', r1.length);
      if (r1.length) return { rows: r1, sql: s1, stage: 'STAGE1_UPPER_EQ', reason: 'case-ins code match' };
    } catch (e) {
      console.warn('RELAX STAGE1 error:', e.message);
    }
  }

  // STAGE2: name-likes to LOWER(col) LIKE '%lit%'
  let s2 = sql, changed2 = false;
  eqs.forEach(({ col, lit }) => {
    if (!isLikelyCodeToken(lit)) {
      const rx = new RegExp(`\\b\`?${escapeRegExp(col)}\`?\\s*=\\s*'${escapeRegExp(lit)}'`, 'gi');
      const rep = `LOWER(${col}) LIKE '%${safeSQLString(lit).toLowerCase()}%'`;
      if (rx.test(s2)) { s2 = s2.replace(rx, rep); changed2 = true; }
    }
  });
  if (changed2) {
    console.log('RELAX (MYSQL) STAGE2 SQL →', s2);
    try {
      const r2 = await executor(s2);
      console.log('RELAX STAGE2 ROWS →', r2.length);
      if (r2.length) return { rows: r2, sql: s2, stage: 'STAGE2_LIKE', reason: 'partial name match' };
    } catch (e) {
      console.warn('RELAX STAGE2 error:', e.message);
    }
  }

  // STAGE3: OR across name cols
  if (primaryTable && nameCols.length) {
    const nameLits = eqs.filter(({ lit }) => !isLikelyCodeToken(lit));
    if (nameLits.length) {
      const lit0 = nameLits[0].lit;
      const orExpr = buildNameOrPredicate(nameCols, lit0, 'mysql');
      const rx0 = new RegExp(`\\b\`?${escapeRegExp(nameLits[0].col)}\`?\\s*=\\s*'${escapeRegExp(lit0)}'`, 'i');
      let s3 = sql;
      if (rx0.test(s3)) {
        s3 = s3.replace(rx0, orExpr);
        console.log('RELAX (MYSQL) STAGE3 SQL →', s3);
        try {
          const r3 = await executor(s3);
          console.log('RELAX STAGE3 ROWS →', r3.length);
          if (r3.length) return { rows: r3, sql: s3, stage: 'STAGE3_NAME_OR', reason: 'broaden name across cols' };
        } catch (e) {
          console.warn('RELAX STAGE3 error:', e.message);
        }
      }
    }
  }

  console.log('RELAX (MYSQL): no recovery.');
  return null;
}

/**
 * SQLite/Excel relax pipeline (no fuzzy).
 * executor(sql) -> Promise<rows[]>
 */
async function relaxOnZeroRowsSqlite({ sql, schemaMap, executor, tableName }) {
  console.log('RELAX (SQLITE): start.');
  const eqs = [];
  const reEq = /"?(?:([A-Z_][A-Z0-9_$]*?)\.)?([A-Z_][A-Z0-9_$]*)"?\s*=\s*'([^']*)'/gi;
  let m;
  while ((m = reEq.exec(sql)) !== null) {
    // m[1] optional tbl; m[2] col; m[3] lit
    const col = m[2];
    const lit = m[3];
    eqs.push({ col, lit });
  }
  console.log('RELAX (SQLITE): eq preds →', eqs);
  if (!eqs.length) return null;

  // SQLite queries may be single-table; use passed tableName if not parseable.
  const primaryTable = detectPrimaryTableFromSQL(sql) || (tableName ? tableName.toUpperCase() : null);
  console.log('RELAX (SQLITE): primary table →', primaryTable);
  const nameCols = primaryTable ? getNameColsForTable(primaryTable, schemaMap) : [];
  console.log('RELAX (SQLITE): name cols →', nameCols);

  // STAGE1: UPPER eq for code tokens
  let s1 = sql, changed1 = false;
  eqs.forEach(({ col, lit }) => {
    if (isLikelyCodeToken(lit)) {
      const rx = new RegExp(`\\b${escapeRegExp(col)}\\s*=\\s*'${escapeRegExp(lit)}'`, 'gi');
      const rep = `UPPER(${col}) = UPPER('${safeSQLString(lit)}')`;
      if (rx.test(s1)) { s1 = s1.replace(rx, rep); changed1 = true; }
    }
  });
  if (changed1) {
    console.log('RELAX (SQLITE) STAGE1 SQL →', s1);
    try {
      const r1 = await executor(s1);
      console.log('RELAX STAGE1 ROWS →', r1.length);
      if (r1.length) return { rows: r1, sql: s1, stage: 'STAGE1_UPPER_EQ', reason: 'case-ins code match' };
    } catch (e) { console.warn('RELAX STAGE1 error:', e.message); }
  }

  // STAGE2: UPPER LIKE
  let s2 = sql, changed2 = false;
  eqs.forEach(({ col, lit }) => {
    if (!isLikelyCodeToken(lit)) {
      const rx = new RegExp(`\\b${escapeRegExp(col)}\\s*=\\s*'${escapeRegExp(lit)}'`, 'gi');
      const rep = `UPPER(${col}) LIKE UPPER('%${safeSQLString(lit)}%')`;
      if (rx.test(s2)) { s2 = s2.replace(rx, rep); changed2 = true; }
    }
  });
  if (changed2) {
    console.log('RELAX (SQLITE) STAGE2 SQL →', s2);
    try {
      const r2 = await executor(s2);
      console.log('RELAX STAGE2 ROWS →', r2.length);
      if (r2.length) return { rows: r2, sql: s2, stage: 'STAGE2_LIKE', reason: 'partial name match' };
    } catch (e) { console.warn('RELAX STAGE2 error:', e.message); }
  }

  // STAGE3: OR across name cols
  if (primaryTable && nameCols.length) {
    const nameLits = eqs.filter(({ lit }) => !isLikelyCodeToken(lit));
    if (nameLits.length) {
      const lit0 = nameLits[0].lit;
      const orExpr = buildNameOrPredicate(nameCols, lit0, 'sqlite');
      const rx0 = new RegExp(`\\b${escapeRegExp(nameLits[0].col)}\\s*=\\s*'${escapeRegExp(lit0)}'`, 'i');
      let s3 = sql;
      if (rx0.test(s3)) {
        s3 = s3.replace(rx0, orExpr);
        console.log('RELAX (SQLITE) STAGE3 SQL →', s3);
        try {
          const r3 = await executor(s3);
          console.log('RELAX STAGE3 ROWS →', r3.length);
          if (r3.length) return { rows: r3, sql: s3, stage: 'STAGE3_NAME_OR', reason: 'broaden name across cols' };
        } catch (e) { console.warn('RELAX STAGE3 error:', e.message); }
      }
    }
  }

  console.log('RELAX (SQLITE): no recovery.');
  return null;
}


/******************************************************************
*  ASK and RECOMMENDED Functions FOR Snowflake 
* ---------------------------------------------------------- */

async function getSnowflakeMetadata(dashboardId, assetIds = null, tables = null) {
  console.log('─── getSnowflakeMetadata ENTER ───');
  console.log('params →', { dashboardId, assetIds, tables });

  /* ── A. Resolve call mode ───────────────────────── */
  let resolvedAssetIds, tableNames,
    queryPrompt, summaryPrompt, graphPrompt, platform;

  if (dashboardId) {
    console.log('[mode] dashboard-centric');

    const meta = await getAssetMetadata(dashboardId);
    console.log('[dashboard meta]', meta);

    if (meta.platform.toLowerCase() !== 'snowflake') {
      throw new Error(
        `Dashboard ${dashboardId} is backed by ${meta.platform}, not Snowflake`
      );
    }

    resolvedAssetIds = meta.assetIds;
    resolvedAssetIds = normaliseIdArray(resolvedAssetIds);
    ({ queryPrompt, summaryPrompt, graphPrompt, platform } = meta);
    tableNames = null;                  // derive later
  } else if (Array.isArray(assetIds) && assetIds.length) {
    console.log('[mode] asset-array-centric');

    resolvedAssetIds = assetIds;
    resolvedAssetIds = normaliseIdArray(resolvedAssetIds);

    /** RULE:
     *  • multi-ID   → ignore caller table hints
     *  • single-ID  → honour a single-name override
     */
    tableNames =
      assetIds.length === 1 &&
        Array.isArray(tables) &&
        tables.length === 1
        ? tables
        : null;

    console.log('tableNames override after rule:', tableNames);
    queryPrompt = summaryPrompt = graphPrompt = null;
    platform = 'Snowflake';
  } else {
    throw new Error(
      'Invalid parameters. Provide dashboardId OR a non-empty assetIds[] array'
    );
  }

  console.log('resolvedAssetIds →', resolvedAssetIds);

  /* ── B. Pull metadata for ALL assetIds ───────────── */
  return new Promise((resolve, reject) => {
    const connection =
      connectionProvider.mysqlConnectionStringProvider.getMysqlConnection();

    const placeholders = resolvedAssetIds.map(() => '?').join(',');
    const sql = `
      SELECT s.id,
             s.warehouse_name,
             s.database_name,
             s.schema_name,
             s.table_name        AS tableName,
             s.table_description AS tableDescription,
             c.account_id,
             c.username
      FROM snowflake_table_asset s
      JOIN snowflake_config      c ON c.id = s.snowflake_config_id
      WHERE s.id IN (${placeholders})
    `;

    console.log('[SQL] meta query:', sql);
    console.log('[SQL] params     :', resolvedAssetIds);

    connection.query(sql, resolvedAssetIds, (err, rows) => {
      connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(connection);

      if (err) {
        console.error('[SQL ERROR]', err);
        return reject(err);
      }
      console.log('[SQL rows fetched]', rows.length);

      if (!rows.length) {
        return reject(
          new Error(
            `No Snowflake asset found for asset_id IN (${resolvedAssetIds.join(',')})`
          )
        );
      }

      /* consistency check */
      const [first] = rows;
      const scopeOK = rows.every(
        (r) =>
          r.warehouse_name === first.warehouse_name &&
          r.database_name === first.database_name &&
          r.schema_name === first.schema_name
      );
      console.log('scope consistent?', scopeOK);
      if (!scopeOK) {
        return reject(
          new Error(
            'Assets belong to different warehouse/database/schema – not supported'
          )
        );
      }

      /* ── C. Build finalTables ─────────────────────── */
      let finalTables;
      if (tableNames) {
        console.log('[override mode] using caller tableNames');
        finalTables = tableNames.map((n) => ({ name: n, description: null }));
      } else {
        console.log('[derive mode] table names from rows');
        const seen = new Set();
        finalTables = rows
          .filter((r) => !seen.has(r.tableName) && seen.add(r.tableName))
          .map((r) => ({
            name: r.tableName,
            description: r.tableDescription || null,
          }));
      }
      console.log('finalTables →', finalTables.map(t => t.name));

      resolve({
        assetIds: resolvedAssetIds,
        platform,
        queryPrompt,
        summaryPrompt,
        graphPrompt,
        warehouse_name: first.warehouse_name,
        dataset: first.database_name,
        schema_name: first.schema_name,
        tables_names: finalTables.map((t) => t.name),
        tables: finalTables,
        account_id: first.account_id,
        username: first.username,
      });
    });
  });
}

exports.getRecommendedQuestionsForSnowflake = async function (req, res) {
  console.log('─── getRecommendedQuestionsForSnowflake ENTER ───');
  console.log('RAW body:', req.body);

  let { dashboardId, assetIds, assetId, tables, table } = req.body;

  /* ---------- normalise request fields ---------- */
  if (!assetIds) {
    if (Array.isArray(assetId)) assetIds = assetId;
    else if (assetId != null) assetIds = [assetId];
  }

  if (!tables) {
    if (Array.isArray(table)) tables = table;
    else if (table != null) tables = [table];
  }

  /* flatten accidental nesting */
  // if (Array.isArray(assetIds) &&
  //   assetIds.length === 1 &&
  //   Array.isArray(assetIds[0])) {
  //   assetIds = assetIds[0];
  // }

  assetIds = normaliseIdArray(assetIds ?? assetId);
  tables = normaliseIdArray(tables ?? table);

  console.log('NORMALISED →', { dashboardId, assetIds, tables });

  const idsMode = Array.isArray(assetIds) && assetIds.length;
  if (!dashboardId && !idsMode) {
    return res.status(400).json({
      error:
        'Invalid request. Provide either "dashboardId" or a non-empty "assetIds" array',
    });
  }

  /* ── 1. Metadata ─────────────────────────────── */
  let meta;
  try {
    const tableArg = idsMode && assetIds.length > 1 ? null : tables || null;
    console.log('Calling getSnowflakeMetadata with →', {
      dashboardId,
      assetIds,
      tableArg,
    });

    meta = dashboardId
      ? await getSnowflakeMetadata(dashboardId)
      : await getSnowflakeMetadata(null, assetIds, tableArg);

    console.log('[meta received]', {
      dataset: meta.dataset,
      schema: meta.schema_name,
      tables: meta.tables_names,
    });
  } catch (err) {
    console.error('Metadata fetch failed:', err);
    return res.status(404).json({ error: err.message });
  }

  const {
    dataset,
    schema_name,
    tables: richTables,
    tables_names: rawTableNames,
    account_id,
    username,
  } = meta;

  const tableNames = [...new Set(rawTableNames)];
  console.log('Distinct tableNames →', tableNames);

  /* ── 2. Snowflake session ───────────────────── */
  let connection;
  try {
    connection = await exports.createSnowflakeConnection(account_id, username);
    console.log('[Snowflake] connected as', username);

    await executeQuery(connection, `USE DATABASE "${dataset}"`);
    await executeQuery(connection, `USE SCHEMA "${schema_name}"`);

    /* 2-a. columns */
    const inList = tableNames.map((t) => `'${t}'`).join(',');
    const colSql = `
      SELECT TABLE_NAME, COLUMN_NAME, DATA_TYPE
      FROM   INFORMATION_SCHEMA.COLUMNS
      WHERE  TABLE_SCHEMA = '${schema_name}'
        AND  TABLE_NAME   IN (${inList})
    `;
    console.log('[Snowflake] colSql →', colSql);
    const columns = await executeQuery(connection, colSql);
    console.log('[Snowflake] columns fetched:', columns.length);

    /* 2-b. sample rows */
    const dataSample = {};
    for (const tbl of tableNames) {
      console.log(`[Snowflake] sampling → ${tbl}`);
      dataSample[tbl] = await executeQuery(
        connection,
        `SELECT * FROM "${tbl}" LIMIT 100`
      );
    }

    /* ── 3. prompt build ───────────────────────── */
    const groupedCols = {};
    columns.forEach(({ TABLE_NAME, COLUMN_NAME, DATA_TYPE }) => {
      (groupedCols[TABLE_NAME] ||= []).push({
        column_name: COLUMN_NAME,
        data_type: DATA_TYPE,
      });
    });

    const tableMeta = {};
    richTables.forEach(({ name, description }) => {
      tableMeta[name] = {
        description: description || '',
        columns: groupedCols[name] || [],
      };
    });
    console.log('[prompt] tables included:', Object.keys(tableMeta));

    const prompt = `
You are an expert Data Analyst assisting a business user in exploring and extracting meaningful insights from a Snowflake data warehouse. Below are detailed descriptions of relevant tables, their columns, and corresponding purposes:

Tables Metadata:
${JSON.stringify(tableMeta, null, 2)}

Here are small samples (up to 100 rows per table) of actual data to provide additional context:
${JSON.stringify(dataSample, null, 2)}

Based on your deep understanding of business analytics and data exploration, suggest exactly **four** high-level, insightful, and meaningful analytical questions a business stakeholder would realistically ask about this specific data.

Return your response precisely in the following JSON format:
{"recommended_questions":["Q1","Q2","Q3","Q4"]}
`.trim();

    console.log('[prompt length]', prompt.length);

    /* 3-b. OpenAI */
    const openaiResp = await openai.chat.completions.create({
      model: 'gpt-4o-mini',
      max_tokens: 500,
      messages: [{ role: 'user', content: prompt }],
    });
    console.log('[OpenAI] raw output:', openaiResp.choices[0].message.content);

    const jsonBlock = (openaiResp.choices[0].message.content || '').match(/{[\s\S]*}/);
    if (!jsonBlock) {
      console.error('No JSON in OpenAI output');
      return res.status(500).json({ error: 'OpenAI returned invalid format' });
    }

    let recommendedQuestions = [];
    try {
      const parsed = JSON.parse(jsonBlock[0]);
      if (Array.isArray(parsed.recommended_questions))
        recommendedQuestions = parsed.recommended_questions;
    } catch (e) {
      console.error('JSON parse error:', e.message);
      return res.status(500).json({ error: 'Error parsing OpenAI response' });
    }

    return res.json({
      suggestedQuestions: recommendedQuestions,
      table_info: tableMeta,
      data_sample: dataSample,
    });
  } catch (err) {
    console.error('Error in getRecommendedQuestionsForSnowflake:', err);
    return res.status(500).json({ error: 'Internal Server Error' });
  } finally {
    if (connection) {
      connection.destroy((e) =>
        e && console.error('Snowflake disconnect error:', e.message)
      );
    }
  }
};

/* ------------------------------------------------------------------ */
/*  askQuestionForSnowflake  — fully instrumented, multi-asset fix    */
/* ------------------------------------------------------------------ */
// exports.askQuestionForSnowflake = async (req, res) => {
//   const t0 = Date.now();
//   console.log('\n=== askQuestionForSnowflake ENTER ===================================');
//   console.log('RAW BODY →', JSON.stringify(req.body, null, 2));

//   /* ───── 0. unpack & normalise ─────────────────────────────────── */
//   let {
//     question,
//     queryInput,

//     dashboardId,

//     /* modern fields */
//     assetIds,
//     tables,

//     /* legacy fall-backs */
//     assetId,
//     table,
//   } = req.body;

//   // /* legacy → modern coercion */
//   // if (!assetIds) {
//   //   if (Array.isArray(assetId)) assetIds = assetId;     // already an array
//   //   else if (assetId != null) assetIds = [assetId];   // wrap single id
//   // }
//   // if (!tables) {
//   //   if (Array.isArray(table)) tables = table;
//   //   else if (table != null) tables = [table];
//   // }

//   // /* flatten [[50,51,52]] → [50,51,52] */
//   // if (Array.isArray(assetIds) &&
//   //   assetIds.length === 1 &&
//   //   Array.isArray(assetIds[0])) {
//   //   assetIds = assetIds[0];
//   // }

//   assetIds = normaliseIdArray(assetIds ?? assetId);
//   // tables = normaliseIdArray(tables ?? table);
//   tables = normaliseFlatArray(tables ?? table);
//   console.log('NORMALISED →', {
//     dashboardId, assetIds, tables, question, queryInput
//   });

//   const multiMode = Array.isArray(assetIds) && assetIds.length;
//   if (!dashboardId && !multiMode)
//     return res.status(400).json({
//       error: 'Provide dashboardId OR a non-empty assetIds[] array',
//     });

//   if (!question && !queryInput)
//     return res.status(400).json({
//       error: 'Either "question" or "queryInput" must be supplied',
//     });

//   /* ───── 1. metadata lookup ──────────────────────────────────── */
//   let meta, conn;
//   try {
//     /* multi-ID  → ignore caller’s tables[] override */
//     const tableArg =
//       multiMode && assetIds.length > 1 ? null : tables || null;

//     console.log('META CALL →', { dashboardId, assetIds, tableArg });

//     meta = dashboardId
//       ? await getSnowflakeMetadata(dashboardId)
//       : await getSnowflakeMetadata(null, assetIds, tableArg);

//     const {
//       dataset,
//       schema_name,
//       tables: richTables,            // [{ name, description }]
//       tables_names: tableNames,      // simple array of names
//       queryPrompt,
//       platform,
//       account_id,
//       username,
//       assetIds: resolvedAssetIds,
//     } = meta;

//     console.log('META DATASET      :', dataset);
//     console.log('META SCHEMA       :', schema_name);
//     console.log('META TABLES NAMES :', tableNames);
//     console.log('META ACCOUNT      :', account_id, username);
//     console.log('META ASSET IDS    :', resolvedAssetIds);

//     /* ───── FIX: choose table list ──────────────────────────────
//        • multi-asset  → always use the physical names from metadata
//        • single-asset → honour a one-item override if supplied     */
//     const requestedTables =
//       (multiMode && assetIds.length > 1)
//         ? tableNames
//         : (tables && tables.length ? tables : tableNames);

//     console.log('REQUESTED TABLES  :', requestedTables);

//     if (!requestedTables.length)
//       throw new Error('No table names resolved for this request');

//     /* ───── 2. connect to Snowflake ─────────────────────────── */
//     console.log('Connecting to Snowflake…');
//     conn = await exports.createSnowflakeConnection(account_id, username);
//     console.log('Snowflake CONNECTED');

//     await executeQuery(conn, `USE DATABASE "${dataset}"`);
//     await executeQuery(conn, `USE SCHEMA "${schema_name}"`);
//     console.log('Snowflake CONTEXT set →', dataset, schema_name);

//     /* ───── 3. pull column catalogue ─────────────────────────── */
//     const inList = requestedTables.map(t => `'${t}'`).join(',');
//     const colSQL = `
//       SELECT TABLE_NAME, COLUMN_NAME, DATA_TYPE
//       FROM   INFORMATION_SCHEMA.COLUMNS
//       WHERE  TABLE_SCHEMA = '${schema_name.replace(/'/g, "''")}'
//         AND  TABLE_NAME   IN (${inList})
//     `;
//     console.log('COLUMN LOOKUP SQL:', colSQL);

//     const colRows = await executeQuery(conn, colSQL);
//     console.log('COLUMN ROW COUNT  :', colRows.length);

//     /* build schemaMap {TABLE:{description,columns:[…]}} */
//     const schemaMap = {};
//     requestedTables.forEach(tbl => {
//       const desc =
//         richTables.find(r => r.name.toUpperCase() === tbl.toUpperCase())
//           ?.description || '(no description)';
//       schemaMap[tbl] = { description: desc, columns: [] };
//     });
//     colRows.forEach(r =>
//       schemaMap[r.TABLE_NAME].columns.push({
//         column_name: r.COLUMN_NAME,
//         data_type: r.DATA_TYPE,
//       })
//     );
//     console.log('SCHEMA MAP BUILT for', Object.keys(schemaMap));

//     /* ───── 3·b. per-table date min/max discovery ───────────── */
//     const dateStats = {};
//     for (const [tbl, metaInfo] of Object.entries(schemaMap)) {
//       const dateCol = metaInfo.columns.find(c =>
//         /^(DATE|TIMESTAMP)/i.test(c.data_type)
//       )?.column_name;
//       if (!dateCol) continue;

//       try {
//         const [{ MIN_DATE, MAX_DATE }] =
//           await executeQuery(conn,
//             `SELECT MIN(${dateCol}) AS MIN_DATE, MAX(${dateCol}) AS MAX_DATE FROM ${tbl}`);
//         if (MIN_DATE != null && MAX_DATE != null)
//           dateStats[tbl] = { dateCol, MIN_DATE, MAX_DATE };
//       } catch (e) {
//         console.warn(`Date stats failed for ${tbl}`, e.message);
//       }
//     }
//     console.log('DATE STATS        :', dateStats);

//     /* ───── 4. decide SQL source ─────────────────────────────── */
//     let sqlQuery;
//     let chosenTables = [];
//     const isUserGeneratedQuery = Boolean(queryInput);

//     console.log('QUERY MODE        :', isUserGeneratedQuery ? 'USER SQL' : 'AI');

//     if (isUserGeneratedQuery) {
//       /* A) user provided SQL directly */
//       sqlQuery = queryInput;
//       chosenTables = requestedTables;
//       console.log('USER SQL RECEIVED :', sqlQuery);

//     } else {
//       /* B) AI path – natural language question */
//       console.log('NATURAL LANGUAGE Q:', question);

//       const dateHintLines = Object.entries(dateStats)
//         .map(([tbl, s]) => `${tbl}.${s.dateCol} ranges ${s.MIN_DATE} → ${s.MAX_DATE}`)
//         .join('\n');

//       const combinedPrompt = `
// You are a Snowflake SQL expert and data architect.
// <business_question>
// ${question}
// </business_question>

// <available_schema>
// ${Object.entries(schemaMap).map(([tbl, meta]) =>
//         `TABLE: ${tbl}
// PURPOSE: ${meta.description}
// COLUMNS: ${meta.columns.map(c => `${c.column_name} (${c.data_type})`).join(', ')}`).join('\n\n')}
// </available_schema>
// <additional_guidelines>
// • Whenever the user requests a “top N …”, “top-10 …”, “top customers”, etc.:
//   – Build the aggregate normally.
//   – **Exclude** any groups where the ranking metric is NULL
//     (e.g. \`HAVING metric IS NOT NULL\`, or \`COALESCE(metric,0)\` if zero is acceptable).
//   – Sort the results in descending order of that metric.
//   – Apply \`LIMIT N\` and ensure exactly N non-NULL rows are returned.
// </additional_guidelines>

// ${dateHintLines ? `\n<data_hints>\n${dateHintLines}\n</data_hints>` : ''}

// ${queryPrompt ? `\n<additional_guidelines>\n${queryPrompt}\n</additional_guidelines>` : ''}
// `.trim();

//       console.log('AI PROMPT LENGTH  :', combinedPrompt.length);

//       const llmResp = await openai.chat.completions.create({
//         model: 'gpt-4o-mini',
//         temperature: 0.1,
//         max_tokens: 2000,
//         messages: [{ role: 'user', content: combinedPrompt }],
//         tools: [{
//           type: 'function',
//           function: {
//             name: 'generate_snowflake_query',
//             description: 'Analyse schema, pick tables, return SQL',
//             parameters: {
//               type: 'object',
//               properties: {
//                 selected_tables: { type: 'array', items: { type: 'string' } },
//                 reasoning: { type: 'string' },
//                 query: { type: 'string' }
//               },
//               required: ['selected_tables', 'reasoning', 'query'],
//             },
//           },
//         }],
//         tool_choice: { type: 'function', function: { name: 'generate_snowflake_query' } },
//       });

//       const toolCall = llmResp.choices?.[0]?.message?.tool_calls?.[0];
//       console.log('AI TOOLCALL RAW   :', toolCall?.function?.arguments);

//       if (!toolCall) throw new Error('LLM omitted tool call');

//       const parsed = JSON.parse(toolCall.function.arguments);
//       console.log('AI PARSED         :', parsed);

//       const { selected_tables, reasoning, query } = parsed;
//       chosenTables = selected_tables;
//       sqlQuery = query;

//       console.log('AI SELECTED TABLES:', selected_tables);
//       console.log('AI REASONING      :', reasoning);
//       console.log('AI SQL            :', sqlQuery);
//     }

//     /* ───── 5. run the SQL ───────────────────────────────────── */
//     console.log('EXECUTING SQL …');
//     let raw = await executeQuery(conn, sqlQuery);
//     console.log('SQL ROWS          :', raw.length);

//     /* zero-row relax logic unchanged … */

//     const rows = raw.filter(r => Object.values(r).some(v => v != null)).slice(0, 1000);
//     console.log('RETURN ROWS       :', rows.length);

//     const domoResult = {
//       // columns: Object.keys(rows[0] || {}).map(name => ({ name })),
//       columns: applyColumnFormatting(                               // ← format
//         Object.keys(rows[0] || {}).map(name => ({ name }))
//       ),
//       rows: rows.map(r => Object.values(r)),
//     };

//     /* column formatting unchanged … */

//     /* ───── 6. respond ───────────────────────────────────────── */
//     console.log('SUCCESS → returning JSON');
//     res.json({
//       domoResult,
//       query: sqlQuery,
//       completion_tokens: 0,
//       prompt_tokens: 0,
//       assetIds: meta.assetIds,
//       platform,
//       isUserGeneratedQuery,
//       ...(chosenTables.length && !isUserGeneratedQuery && { aiSelectedTables: chosenTables })
//     });

//   } catch (err) {
//     console.error('askQuestionForSnowflake ERROR:', err);
//     res.status(500).json({ error: err.message || 'Internal Server Error' });
//   } finally {
//     if (conn) conn.destroy?.();
//     console.log('askQuestionForSnowflake ⏱', Date.now() - t0, 'ms');
//   }
// };

// /* ------------------------------------------------------------------ */
// /*  askQuestionForSnowflake  — fully instrumented, multi-asset fix    */
// /*      + resilient text filters (case-ins, partial, code tokens)     */
// /*      + zero-row relax pipeline                                     */
// /* ------------------------------------------------------------------ */
// exports.askQuestionForSnowflake = async (req, res) => {
//   const t0 = Date.now();
//   console.log('\n=== askQuestionForSnowflake ENTER ===================================');
//   console.log('RAW BODY →', JSON.stringify(req.body, null, 2));

//   /* ---------------------------------------------------------------- */
//   /* ★ NEW: local helper utilities (scoped here; no external changes) */
//   /* ---------------------------------------------------------------- */

//   // Escape single quotes for SQL literals.
//   function safeSQLString(s) {
//     return String(s).replace(/'/g, "''");
//   }

//   // Escape for regex building.
//   function escapeRegExp(s) {
//     return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
//   }

//   // Heuristic: detect code-like tokens (IDs, SKUs) — alnum, no spaces, length <= 32.
//   // Strong signal: contains a digit OR is all caps.
//   function isLikelyCodeToken(tok) {
//     const t = tok.trim();
//     if (!t) return false;
//     if (/\s/.test(t)) return false;
//     if (t.length > 32) return false;
//     if (/[0-9]/.test(t)) return true;
//     if (t === t.toUpperCase() && t.length <= 10) return true;
//     return false;
//   }

//   // Extract code-like tokens from free text question (very lightweight).
//   function extractLikelyCodeTokens(text) {
//     const out = new Set();
//     const re = /\b[a-z0-9][a-z0-9-_]*\b/gi;
//     let m;
//     while ((m = re.exec(text)) !== null) {
//       const tok = m[0];
//       if (isLikelyCodeToken(tok)) out.add(tok.toUpperCase());
//     }
//     return Array.from(out);
//   }

//   // Build a list of candidate "name" columns from schemaMap
//   // (columns whose names contain NAME, ACCOUNT, CUSTOMER, COMPANY, REP, SELLER, VENDOR).
//   function getLikelyNameColumns(schemaMap) {
//     const arr = [];
//     const pat = /(NAME|ACCOUNT|CUSTOMER|COMPANY|REP|SELLER|VENDOR)/i;
//     for (const [tbl, meta] of Object.entries(schemaMap || {})) {
//       meta.columns.forEach(c => {
//         if (pat.test(c.column_name)) arr.push({ tbl, col: c.column_name });
//       });
//     }
//     return arr;
//   }

//   // Return string columns map: {TBL -> Set(col)} for VARCHAR/CHAR/TEXT-ish.
//   function getStringColumns(schemaMap) {
//     const out = {};
//     for (const [tbl, meta] of Object.entries(schemaMap || {})) {
//       out[tbl] = new Set(
//         meta.columns
//           .filter(c => /CHAR|TEXT|STRING|VAR/i.test(c.data_type))
//           .map(c => c.column_name)
//       );
//     }
//     return out;
//   }

//   // Attempt to detect the primary table name from a simple SELECT ... FROM X query
//   // (works for 1-table queries; leaves null if multi-join / subquery).
//   function detectPrimaryTableFromSQL(sql) {
//     const m = /\bFROM\s+([A-Z0-9_."`]+)/i.exec(sql);
//     if (!m) return null;
//     // Strip quotes/delims
//     return m[1].replace(/["`]/g, '').toUpperCase();
//   }

//   // Given a table and schemaMap, return an array of *valid* name columns in that table.
//   function getNameColsForTable(tblUpper, schemaMap) {
//     const meta = Object.entries(schemaMap).find(([t]) => t.toUpperCase() === tblUpper);
//     if (!meta) return [];
//     const pat = /(NAME|ACCOUNT|CUSTOMER|COMPANY|REP|SELLER|VENDOR)/i;
//     return meta[1].columns.filter(c => pat.test(c.column_name)).map(c => c.column_name);
//   }

//   // Generate OR expression across name columns for a given literal.
//   function buildNameOrPredicate(cols, lit) {
//     if (!cols.length) return null;
//     const esc = safeSQLString(lit);
//     return '(' + cols.map(c => `${c} ILIKE '%${esc}%'`).join(' OR ') + ')';
//   }

//   // -----------------------------------------------------------------
//   // Zero-row relaxation pipeline
//   //   Given original SQL & schema context, produce successively looser
//   //   variants to recover rows when the LLM was too strict / case-sensitive.
//   //   Returns { rows, sql, stage, reason } or null if no recovery.
//   // -----------------------------------------------------------------
//   async function relaxOnZeroRows({ conn, sql, schemaMap }) {
//     console.log('RELAX: starting zero-row relax pipeline.');

//     // Gather equality predicates col='literal' (very simple regex; no join alias support).
//     const eqs = [];
//     const reEq = /([A-Z_][A-Z0-9_$]*)\s*=\s*'([^']*)'/gi;
//     let m;
//     while ((m = reEq.exec(sql)) !== null) {
//       eqs.push({ col: m[1], lit: m[2] });
//     }
//     console.log('RELAX: detected equality predicates →', eqs);

//     // If no equality predicates, nothing to relax.
//     if (!eqs.length) {
//       console.log('RELAX: no equality predicates found; aborting relax.');
//       return null;
//     }

//     // Identify primary table (best-effort).
//     const primaryTable = detectPrimaryTableFromSQL(sql);
//     console.log('RELAX: primary table heuristic →', primaryTable);

//     // Precompute name columns for primary table.
//     const nameCols = primaryTable ? getNameColsForTable(primaryTable, schemaMap) : [];
//     console.log('RELAX: candidate name columns in primary table →', nameCols);

//     // STAGE 1 --------------------------------------------------------
//     // Convert equality on likely *code* tokens to case-insensitive UPPER() equality.
//     let s1 = sql;
//     let changed1 = false;
//     eqs.forEach(({ col, lit }) => {
//       if (isLikelyCodeToken(lit)) {
//         const rx = new RegExp(`\\b${escapeRegExp(col)}\\s*=\\s*'${escapeRegExp(lit)}'`, 'gi');
//         const rep = `UPPER(${col}) = UPPER('${safeSQLString(lit)}')`;
//         if (rx.test(s1)) {
//           s1 = s1.replace(rx, rep);
//           changed1 = true;
//         }
//       }
//     });
//     if (changed1) {
//       console.log('RELAX STAGE1 SQL →', s1);
//       try {
//         const r1 = await executeQuery(conn, s1);
//         console.log('RELAX STAGE1 ROWS →', r1.length);
//         if (r1.length) return { rows: r1, sql: s1, stage: 'STAGE1_UPPER_EQ', reason: 'case-insensitive code match' };
//       } catch (e) {
//         console.warn('RELAX STAGE1 error:', e.message);
//       }
//     }

//     // STAGE 2 --------------------------------------------------------
//     // Replace remaining equality predicates with ILIKE '%lit%' (name fuzzy).
//     let s2 = sql;
//     let changed2 = false;
//     eqs.forEach(({ col, lit }) => {
//       if (!isLikelyCodeToken(lit)) {
//         const rx = new RegExp(`\\b${escapeRegExp(col)}\\s*=\\s*'${escapeRegExp(lit)}'`, 'gi');
//         const rep = `${col} ILIKE '%${safeSQLString(lit)}%'`;
//         if (rx.test(s2)) {
//           s2 = s2.replace(rx, rep);
//           changed2 = true;
//         }
//       }
//     });
//     if (changed2) {
//       console.log('RELAX STAGE2 SQL →', s2);
//       try {
//         const r2 = await executeQuery(conn, s2);
//         console.log('RELAX STAGE2 ROWS →', r2.length);
//         if (r2.length) return { rows: r2, sql: s2, stage: 'STAGE2_ILIKE', reason: 'partial name match' };
//       } catch (e) {
//         console.warn('RELAX STAGE2 error:', e.message);
//       }
//     }

//     // STAGE 3 --------------------------------------------------------
//     // If still no rows & we have primary table name cols, broaden to OR across them
//     // for ANY equality literal that looked like a *name* (not code).
//     if (primaryTable && nameCols.length) {
//       // We only attempt if at least one non-code literal was present.
//       const nameLits = eqs.filter(({ lit }) => !isLikelyCodeToken(lit));
//       if (nameLits.length) {
//         // Use first name literal as driver (common case: user name fragment).
//         const lit0 = nameLits[0].lit;
//         const orExpr = buildNameOrPredicate(nameCols, lit0);
//         if (orExpr) {
//           // Replace the *first* equality predicate (name one) with OR expr; leave others intact.
//           const rx0 = new RegExp(`\\b${escapeRegExp(nameLits[0].col)}\\s*=\\s*'${escapeRegExp(nameLits[0].lit)}'`, 'i');
//           let s3 = sql;
//           if (rx0.test(s3)) {
//             s3 = s3.replace(rx0, orExpr);
//             console.log('RELAX STAGE3 SQL →', s3);
//             try {
//               const r3 = await executeQuery(conn, s3);
//               console.log('RELAX STAGE3 ROWS →', r3.length);
//               if (r3.length) return { rows: r3, sql: s3, stage: 'STAGE3_NAME_OR', reason: 'broaden name across columns' };
//             } catch (e) {
//               console.warn('RELAX STAGE3 error:', e.message);
//             }
//           }
//         }
//       }
//     }

//     // STAGE 4 (optional fuzzy) --------------------------------------
//     // Attempt Levenshtein fuzzy if EDITDISTANCE available & we can fully parse query.
//     // For simplicity, we attempt only when query appears to be an aggregate SELECT
//     // from a *single* table with one grouping + one SUM metric.
//     // This is a narrow rescue but catches the Sophia Jacksn / P0200 typos if prior sts fail.
//     if (primaryTable && eqs.length === 1) {
//       const { col: col0, lit: lit0 } = eqs[0];
//       const esc = safeSQLString(lit0);
//       // We'll build a small WITH fuzzy AS (...) then re-run the aggregate substituting the best match.
//       // NOTE: This is conservative; if the literal is code-like we upper() eq; else we top-1 closest name.
//       const isCode = isLikelyCodeToken(lit0);
//       let fuzzyLitSQL;
//       if (isCode) {
//         fuzzyLitSQL = `(SELECT DISTINCT ${col0} FROM ${primaryTable} WHERE EDITDISTANCE(UPPER(${col0}), UPPER('${esc}')) <= 2 ORDER BY EDITDISTANCE(UPPER(${col0}), UPPER('${esc}')) LIMIT 1)`;
//       } else {
//         // Use nameCols if we have them; fallback to the original column.
//         const candidateCols = nameCols.length ? nameCols : [col0];
//         const unionParts = candidateCols.map(c =>
//           `SELECT ${c} AS VAL, EDITDISTANCE(UPPER(${c}), UPPER('${esc}')) AS DIST FROM ${primaryTable}`
//         );
//         fuzzyLitSQL = `(SELECT VAL FROM (${unionParts.join(' UNION ALL ')}) ORDER BY DIST LIMIT 1)`;
//       }

//       // Replace original literal with fuzzy derived subquery
//       const rxF = new RegExp(`\\b${escapeRegExp(col0)}\\s*=\\s*'${escapeRegExp(lit0)}'`, 'i');
//       let s4 = sql;
//       if (rxF.test(s4)) {
//         s4 = s4.replace(rxF, `${col0} = ${fuzzyLitSQL}`);
//         console.log('RELAX STAGE4 SQL →', s4);
//         try {
//           const r4 = await executeQuery(conn, s4);
//           console.log('RELAX STAGE4 ROWS →', r4.length);
//           if (r4.length) return { rows: r4, sql: s4, stage: 'STAGE4_FUZZY', reason: 'fuzzy editdistance match' };
//         } catch (e) {
//           console.warn('RELAX STAGE4 error:', e.message);
//         }
//       }
//     }

//     // Nothing worked
//     console.log('RELAX: no variants returned rows.');
//     return null;
//   }

//   /* ───── 0. unpack & normalise ─────────────────────────────────── */
//   let {
//     question,
//     queryInput,

//     dashboardId,

//     /* modern fields */
//     assetIds,
//     tables,

//     /* legacy fall-backs */
//     assetId,
//     table,
//   } = req.body;

//   // /* legacy → modern coercion */
//   // if (!assetIds) {
//   //   if (Array.isArray(assetId)) assetIds = assetId;     // already an array
//   //   else if (assetId != null) assetIds = [assetId];   // wrap single id
//   // }
//   // if (!tables) {
//   //   if (Array.isArray(table)) tables = table;
//   //   else if (table != null) tables = [table];
//   // }

//   // /* flatten [[50,51,52]] → [50,51,52] */
//   // if (Array.isArray(assetIds) &&
//   //   assetIds.length === 1 &&
//   //   Array.isArray(assetIds[0])) {
//   //   assetIds = assetIds[0];
//   // }

//   assetIds = normaliseIdArray(assetIds ?? assetId);
//   // tables = normaliseIdArray(tables ?? table);
//   tables = normaliseFlatArray(tables ?? table);
//   console.log('NORMALISED →', {
//     dashboardId, assetIds, tables, question, queryInput
//   });

//   const multiMode = Array.isArray(assetIds) && assetIds.length;
//   if (!dashboardId && !multiMode)
//     return res.status(400).json({
//       error: 'Provide dashboardId OR a non-empty assetIds[] array',
//     });

//   if (!question && !queryInput)
//     return res.status(400).json({
//       error: 'Either "question" or "queryInput" must be supplied',
//     });

//   /* ───── 1. metadata lookup ──────────────────────────────────── */
//   let meta, conn;
//   try {
//     /* multi-ID  → ignore caller’s tables[] override */
//     const tableArg =
//       multiMode && assetIds.length > 1 ? null : tables || null;

//     console.log('META CALL →', { dashboardId, assetIds, tableArg });

//     meta = dashboardId
//       ? await getSnowflakeMetadata(dashboardId)
//       : await getSnowflakeMetadata(null, assetIds, tableArg);

//     const {
//       dataset,
//       schema_name,
//       tables: richTables,            // [{ name, description }]
//       tables_names: tableNames,      // simple array of names
//       queryPrompt,
//       platform,
//       account_id,
//       username,
//       assetIds: resolvedAssetIds,
//     } = meta;

//     console.log('META DATASET      :', dataset);
//     console.log('META SCHEMA       :', schema_name);
//     console.log('META TABLES NAMES :', tableNames);
//     console.log('META ACCOUNT      :', account_id, username);
//     console.log('META ASSET IDS    :', resolvedAssetIds);

//     /* ───── FIX: choose table list ──────────────────────────────
//        • multi-asset  → always use the physical names from metadata
//        • single-asset → honour a one-item override if supplied     */
//     const requestedTables =
//       (multiMode && assetIds.length > 1)
//         ? tableNames
//         : (tables && tables.length ? tables : tableNames);

//     console.log('REQUESTED TABLES  :', requestedTables);

//     if (!requestedTables.length)
//       throw new Error('No table names resolved for this request');

//     /* ───── 2. connect to Snowflake ─────────────────────────── */
//     console.log('Connecting to Snowflake…');
//     conn = await exports.createSnowflakeConnection(account_id, username);
//     console.log('Snowflake CONNECTED');

//     await executeQuery(conn, `USE DATABASE "${dataset}"`);
//     await executeQuery(conn, `USE SCHEMA "${schema_name}"`);
//     console.log('Snowflake CONTEXT set →', dataset, schema_name);

//     /* ───── 3. pull column catalogue ─────────────────────────── */
//     const inList = requestedTables.map(t => `'${t}'`).join(',');
//     const colSQL = `
//       SELECT TABLE_NAME, COLUMN_NAME, DATA_TYPE
//       FROM   INFORMATION_SCHEMA.COLUMNS
//       WHERE  TABLE_SCHEMA = '${schema_name.replace(/'/g, "''")}'
//         AND  TABLE_NAME   IN (${inList})
//     `;
//     console.log('COLUMN LOOKUP SQL:', colSQL);

//     const colRows = await executeQuery(conn, colSQL);
//     console.log('COLUMN ROW COUNT  :', colRows.length);

//     /* build schemaMap {TABLE:{description,columns:[…]}} */
//     const schemaMap = {};
//     requestedTables.forEach(tbl => {
//       const desc =
//         richTables.find(r => r.name.toUpperCase() === tbl.toUpperCase())
//           ?.description || '(no description)';
//       schemaMap[tbl] = { description: desc, columns: [] };
//     });
//     colRows.forEach(r =>
//       schemaMap[r.TABLE_NAME].columns.push({
//         column_name: r.COLUMN_NAME,
//         data_type: r.DATA_TYPE,
//       })
//     );
//     console.log('SCHEMA MAP BUILT for', Object.keys(schemaMap));

//     /* ───── 3·b. per-table date min/max discovery ───────────── */
//     const dateStats = {};
//     for (const [tbl, metaInfo] of Object.entries(schemaMap)) {
//       const dateCol = metaInfo.columns.find(c =>
//         /^(DATE|TIMESTAMP)/i.test(c.data_type)
//       )?.column_name;
//       if (!dateCol) continue;

//       try {
//         const [{ MIN_DATE, MAX_DATE }] =
//           await executeQuery(conn,
//             `SELECT MIN(${dateCol}) AS MIN_DATE, MAX(${dateCol}) AS MAX_DATE FROM ${tbl}`);
//         if (MIN_DATE != null && MAX_DATE != null)
//           dateStats[tbl] = { dateCol, MIN_DATE, MAX_DATE };
//       } catch (e) {
//         console.warn(`Date stats failed for ${tbl}`, e.message);
//       }
//     }
//     console.log('DATE STATS        :', dateStats);

//     /* ---------------------------------------------------------------- */
//     /* ★ NEW: dynamic matching context derived from question & schema   */
//     /* ---------------------------------------------------------------- */
//     const codeTokens = extractLikelyCodeTokens(question || '');
//     console.log('AI CODE TOKENS    :', codeTokens);

//     const allNameCols = getLikelyNameColumns(schemaMap).map(x => `${x.tbl}.${x.col}`);
//     console.log('AI NAME COLS      :', allNameCols);

//     const codeHintLines = codeTokens.length
//       ? codeTokens.map(ct => `User mentioned code ${ct}; treat code comparisons as case-insensitive.`).join('\n')
//       : '';

//     const nameColsHintLines = allNameCols.length
//       ? `Candidate name columns: ${allNameCols.join(', ')}`
//       : '';

//     // Guidelines that instruct the LLM to be resilient to casing & partials.
//     const textMatchGuidelines = `
// • Treat user-provided text filters as case-insensitive.
//   – For free-text names (people / companies), use ILIKE with %wildcards (e.g., \`COL ILIKE '%text%'\`).
//   – For code-like fields (IDs, SKUs, product numbers) compare case-insensitive (e.g., \`UPPER(COL) = UPPER('CODE')\`).
// • If a user text fragment could match multiple name columns, apply an OR across those columns that exist in the tables you select.
// • Avoid over-restricting: prefer partial matches unless the user explicitly says "exact".
// ${nameColsHintLines ? '• ' + nameColsHintLines : ''}
// ${codeHintLines ? '• ' + codeHintLines : ''}
// `.trim();

//     /* ───── 4. decide SQL source ─────────────────────────────── */
//     let sqlQuery;
//     let chosenTables = [];
//     const isUserGeneratedQuery = Boolean(queryInput);

//     console.log('QUERY MODE        :', isUserGeneratedQuery ? 'USER SQL' : 'AI');

//     if (isUserGeneratedQuery) {
//       /* A) user provided SQL directly */
//       sqlQuery = queryInput;
//       chosenTables = requestedTables;
//       console.log('USER SQL RECEIVED :', sqlQuery);

//     } else {
//       /* B) AI path – natural language question */
//       console.log('NATURAL LANGUAGE Q:', question);

//       const dateHintLines = Object.entries(dateStats)
//         .map(([tbl, s]) => `${tbl}.${s.dateCol} ranges ${s.MIN_DATE} → ${s.MAX_DATE}`)
//         .join('\n');

//       // ----------------------------------------------------------------
//       // ORIGINAL PROMPT (augmented with textMatchGuidelines + code hints)
//       // ----------------------------------------------------------------
//       const combinedPrompt = `
// You are a Snowflake SQL expert and data architect.
// You MUST generate *read-only* SQL (SELECT-only); no DDL, no writes.
// Follow all schema & matching rules. Output valid Snowflake SQL.

// <business_question>
// ${question}
// </business_question>

// <available_schema>
// ${Object.entries(schemaMap).map(([tbl, meta]) =>
//         `TABLE: ${tbl}
// PURPOSE: ${meta.description}
// COLUMNS: ${meta.columns.map(c => `${c.column_name} (${c.data_type})`).join(', ')}`).join('\n\n')}
// </available_schema>

// <additional_guidelines>
// • Whenever the user requests a “top N …”, “top-10 …”, “top customers”, etc.:
//   – Build the aggregate normally.
//   – **Exclude** any groups where the ranking metric is NULL
//     (e.g. \`HAVING metric IS NOT NULL\`, or \`COALESCE(metric,0)\` if zero is acceptable).
//   – Sort the results in descending order of that metric.
//   – Apply \`LIMIT N\` and ensure exactly N non-NULL rows are returned.
// </additional_guidelines>

// <text_matching_rules>
// ${textMatchGuidelines}
// </text_matching_rules>
// ${dateHintLines ? `\n<data_hints>\n${dateHintLines}\n</data_hints>` : ''}

// ${queryPrompt ? `\n<additional_guidelines>\n${queryPrompt}\n</additional_guidelines>` : ''}
// `.trim();

//       // For debugging you can temporarily log the full prompt (commented out to avoid log bloat):
//       // console.log('AI PROMPT FULL    :\n', combinedPrompt);
//       console.log('AI PROMPT LENGTH  :', combinedPrompt.length);

//       // ----------------------------------------------------------------
//       // ★ NEW: add system message enforcing read-only + table allowlist
//       // (We don't *block* in code; this steers the model.)
//       // ----------------------------------------------------------------
//       const systemMsg = {
//         role: 'system',
//         content: `
// You generate Snowflake SQL.
// Allowed tables: ${requestedTables.join(', ')}.
// Do NOT reference tables outside this allowlist.
// Only SELECT queries; no multi-statement; no writes.
// Return JSON through the function call as specified.`.trim()
//       };

//       const userMsg = { role: 'user', content: combinedPrompt };

//       const llmResp = await openai.chat.completions.create({
//         model: 'gpt-4o-mini',
//         temperature: 0.1,
//         max_tokens: 2000,
//         messages: [systemMsg, userMsg],  // ★ CHANGED: include system + user
//         tools: [{
//           type: 'function',
//           function: {
//             name: 'generate_snowflake_query',
//             description: 'Analyse schema, pick tables, return SQL',
//             parameters: {
//               type: 'object',
//               properties: {
//                 selected_tables: { type: 'array', items: { type: 'string' } },
//                 reasoning: { type: 'string' },
//                 query: { type: 'string' }
//               },
//               required: ['selected_tables', 'reasoning', 'query'],
//             },
//           },
//         }],
//         tool_choice: { type: 'function', function: { name: 'generate_snowflake_query' } },
//       });

//       const toolCall = llmResp.choices?.[0]?.message?.tool_calls?.[0];
//       console.log('AI TOOLCALL RAW   :', toolCall?.function?.arguments);

//       if (!toolCall) throw new Error('LLM omitted tool call');

//       let parsed;
//       try {
//         parsed = JSON.parse(toolCall.function.arguments);
//       } catch (e) {
//         console.error('AI PARSE ERROR    :', e);
//         throw new Error('LLM tool call JSON parse failed');
//       }
//       console.log('AI PARSED         :', parsed);

//       const { selected_tables, reasoning, query } = parsed;
//       chosenTables = selected_tables;
//       sqlQuery = query;

//       console.log('AI SELECTED TABLES:', selected_tables);
//       console.log('AI REASONING      :', reasoning);
//       console.log('AI SQL            :', sqlQuery);

//       /* -------------------------------------------------------------- */
//       /* ★ NEW: light allowlist validation (warn-only by default)       */
//       /*    You can flip `STRICT_ENFORCE` to true to hard-block.        */
//       /* -------------------------------------------------------------- */
//       const STRICT_ENFORCE = false;  // change to true to reject out-of-bounds tables
//       const reqSetUpper = new Set(requestedTables.map(t => t.toUpperCase()));
//       // naive parse: capture bare identifiers after FROM / JOIN
//       const tblMatches = [];
//       const reTbl = /\b(?:FROM|JOIN)\s+([A-Z0-9_."`]+)/gi;
//       let mt;
//       while ((mt = reTbl.exec(sqlQuery)) !== null) {
//         const raw = mt[1].replace(/["`]/g, '');
//         const upper = raw.split('.')[0].toUpperCase(); // drop db.schema qualifiers
//         tblMatches.push(upper);
//       }
//       const bad = tblMatches.filter(t => !reqSetUpper.has(t));
//       if (bad.length) {
//         const msg = `AI query references unauthorized tables: ${bad.join(', ')}`;
//         if (STRICT_ENFORCE) {
//           console.error('AI TABLE VIOLATION:', msg);
//           throw new Error(msg);
//         } else {
//           console.warn('AI TABLE VIOLATION (warn-only):', msg);
//         }
//       }
//     }

//     /* ───── 5. run the SQL ───────────────────────────────────── */
//     console.log('EXECUTING SQL …');
//     let raw = await executeQuery(conn, sqlQuery);
//     console.log('SQL ROWS          :', raw.length);

//     /* zero-row relax logic unchanged … */
//     /* ---------------------------------------------------------------- */
//     /* ★ NEW ZERO-ROW RECOVERY                                         */
//     /*   - Case-insensitive code match                                 */
//     /*   - ILIKE partial name match                                    */
//     /*   - Name-column OR expansion                                    */
//     /*   - Optional fuzzy editdistance                                 */
//     /* ---------------------------------------------------------------- */
//     let relaxInfo = null;
//     if (!raw.length) {
//       try {
//         relaxInfo = await relaxOnZeroRows({ conn, sql: sqlQuery, schemaMap });
//         if (relaxInfo) {
//           raw = relaxInfo.rows;
//           sqlQuery = relaxInfo.sql; // adopt relaxed SQL
//           console.log(`RELAX APPLIED     : ${relaxInfo.stage} (${relaxInfo.reason})`);
//         } else {
//           console.log('RELAX RESULT      : no recovery; keeping original zero-row result.');
//         }
//       } catch (e) {
//         console.warn('RELAX PIPE ERROR  :', e.message);
//       }
//     }

//     const rows = raw.filter(r => Object.values(r).some(v => v != null)).slice(0, 1000);
//     console.log('RETURN ROWS       :', rows.length);

//     const domoResult = {
//       // columns: Object.keys(rows[0] || {}).map(name => ({ name })),
//       columns: applyColumnFormatting(                               // ← format
//         Object.keys(rows[0] || {}).map(name => ({ name }))
//       ),
//       rows: rows.map(r => Object.values(r)),
//     };

//     /* column formatting unchanged … */

//     /* ───── 6. respond ───────────────────────────────────────── */
//     console.log('SUCCESS → returning JSON');
//     res.json({
//       domoResult,
//       query: sqlQuery,
//       completion_tokens: 0,
//       prompt_tokens: 0,
//       assetIds: meta.assetIds,
//       platform,
//       isUserGeneratedQuery,
//       ...(chosenTables.length && !isUserGeneratedQuery && { aiSelectedTables: chosenTables }),
//       ...(relaxInfo && { queryRelaxedFrom: relaxInfo.stage })  // ★ NEW telemetry (optional)
//     });

//   } catch (err) {
//     console.error('askQuestionForSnowflake ERROR:', err);
//     res.status(500).json({ error: err.message || 'Internal Server Error' });
//   } finally {
//     if (conn) conn.destroy?.();
//     console.log('askQuestionForSnowflake ⏱', Date.now() - t0, 'ms');
//   }
// };


/* ------------------------------------------------------------------ */
/*  askQuestionForSnowflake  — fully instrumented, multi-asset fix    */
/*      + resilient text filters (case-ins, partial, code tokens)     */
/*      + zero-row relax pipeline                                     */
/* ------------------------------------------------------------------ */
exports.askQuestionForSnowflake = async (req, res) => {
  const t0 = Date.now();
  console.log('\n=== askQuestionForSnowflake ENTER ===================================');
  console.log('RAW BODY →', JSON.stringify(req.body, null, 2));

  /* ---------------------------------------------------------------- */
  /* ★ NEW: helpers now shared (see top of file).                     */
  /* ---------------------------------------------------------------- */

  /* ───── 0. unpack & normalise ─────────────────────────────────── */
  let {
    question,
    queryInput,

    dashboardId,

    /* modern fields */
    assetIds,
    tables,

    /* legacy fall-backs */
    assetId,
    table,
  } = req.body;

  // /* legacy → modern coercion */
  // if (!assetIds) {
  //   if (Array.isArray(assetId)) assetIds = assetId;     // already an array
  //   else if (assetId != null) assetIds = [assetId];   // wrap single id
  // }
  // if (!tables) {
  //   if (Array.isArray(table)) tables = table;
  //   else if (table != null) tables = [table];
  // }

  // /* flatten [[50,51,52]] → [50,51,52] */
  // if (Array.isArray(assetIds) &&
  //   assetIds.length === 1 &&
  //   Array.isArray(assetIds[0])) {
  //   assetIds = assetIds[0];
  // }

  assetIds = normaliseIdArray(assetIds ?? assetId);
  // tables = normaliseIdArray(tables ?? table);
  tables = normaliseFlatArray(tables ?? table);
  console.log('NORMALISED →', {
    dashboardId, assetIds, tables, question, queryInput
  });

  const multiMode = Array.isArray(assetIds) && assetIds.length;
  if (!dashboardId && !multiMode)
    return res.status(400).json({
      error: 'Provide dashboardId OR a non-empty assetIds[] array',
    });

  if (!question && !queryInput)
    return res.status(400).json({
      error: 'Either "question" or "queryInput" must be supplied',
    });

  /* ───── 1. metadata lookup ──────────────────────────────────── */
  let meta, conn;
  try {
    /* multi-ID  → ignore caller’s tables[] override */
    const tableArg =
      multiMode && assetIds.length > 1 ? null : tables || null;

    console.log('META CALL →', { dashboardId, assetIds, tableArg });

    meta = dashboardId
      ? await getSnowflakeMetadata(dashboardId)
      : await getSnowflakeMetadata(null, assetIds, tableArg);

    const {
      dataset,
      schema_name,
      tables: richTables,            // [{ name, description }]
      tables_names: tableNames,      // simple array of names
      queryPrompt,
      platform,
      account_id,
      username,
      assetIds: resolvedAssetIds,
    } = meta;

    console.log('META DATASET      :', dataset);
    console.log('META SCHEMA       :', schema_name);
    console.log('META TABLES NAMES :', tableNames);
    console.log('META ACCOUNT      :', account_id, username);
    console.log('META ASSET IDS    :', resolvedAssetIds);

    /* ───── FIX: choose table list ──────────────────────────────
       • multi-asset  → always use the physical names from metadata
       • single-asset → honour a one-item override if supplied     */
    const requestedTables =
      (multiMode && assetIds.length > 1)
        ? tableNames
        : (tables && tables.length ? tables : tableNames);

    console.log('REQUESTED TABLES  :', requestedTables);

    if (!requestedTables.length)
      throw new Error('No table names resolved for this request');

    /* ───── 2. connect to Snowflake ─────────────────────────── */
    console.log('Connecting to Snowflake…');
    conn = await exports.createSnowflakeConnection(account_id, username);
    console.log('Snowflake CONNECTED');

    await executeQuery(conn, `USE DATABASE "${dataset}"`);
    await executeQuery(conn, `USE SCHEMA "${schema_name}"`);
    console.log('Snowflake CONTEXT set →', dataset, schema_name);

    /* ───── 3. pull column catalogue ─────────────────────────── */
    const inList = requestedTables.map(t => `'${t}'`).join(',');
    const colSQL = `
      SELECT TABLE_NAME, COLUMN_NAME, DATA_TYPE
      FROM   INFORMATION_SCHEMA.COLUMNS
      WHERE  TABLE_SCHEMA = '${schema_name.replace(/'/g, "''")}'
        AND  TABLE_NAME   IN (${inList})
    `;
    console.log('COLUMN LOOKUP SQL:', colSQL);

    const colRows = await executeQuery(conn, colSQL);
    console.log('COLUMN ROW COUNT  :', colRows.length);

    /* build schemaMap {TABLE:{description,columns:[…]}} */
    const schemaMap = {};
    requestedTables.forEach(tbl => {
      const desc =
        richTables.find(r => r.name.toUpperCase() === tbl.toUpperCase())
          ?.description || '(no description)';
      schemaMap[tbl] = { description: desc, columns: [] };
    });
    colRows.forEach(r =>
      schemaMap[r.TABLE_NAME].columns.push({
        column_name: r.COLUMN_NAME,
        data_type: r.DATA_TYPE,
      })
    );
    console.log('SCHEMA MAP BUILT for', Object.keys(schemaMap));

    /* ───── 3·b. per-table date min/max discovery ───────────── */
    const dateStats = {};
    for (const [tbl, metaInfo] of Object.entries(schemaMap)) {
      const dateCol = metaInfo.columns.find(c =>
        /^(DATE|TIMESTAMP)/i.test(c.data_type)
      )?.column_name;
      if (!dateCol) continue;

      try {
        const [{ MIN_DATE, MAX_DATE }] =
          await executeQuery(conn,
            `SELECT MIN(${dateCol}) AS MIN_DATE, MAX(${dateCol}) AS MAX_DATE FROM ${tbl}`);
        if (MIN_DATE != null && MAX_DATE != null)
          dateStats[tbl] = { dateCol, MIN_DATE, MAX_DATE };
      } catch (e) {
        console.warn(`Date stats failed for ${tbl}`, e.message);
      }
    }
    console.log('DATE STATS        :', dateStats);

    /* ---------------------------------------------------------------- */
    /* ★ NEW: dynamic matching context derived from question & schema   */
    /* ---------------------------------------------------------------- */
    const codeTokens = extractLikelyCodeTokens(question || '');
    console.log('AI CODE TOKENS    :', codeTokens);

    const allNameCols = getLikelyNameColumns(schemaMap).map(x => `${x.tbl}.${x.col}`);
    console.log('AI NAME COLS      :', allNameCols);

    const codeHintLines = codeTokens.length
      ? codeTokens.map(ct => `User mentioned code ${ct}; treat code comparisons as case-insensitive.`).join('\n')
      : '';

    const nameColsHintLines = allNameCols.length
      ? `Candidate name columns: ${allNameCols.join(', ')}`
      : '';

    // Guidelines that instruct the LLM to be resilient to casing & partials.
    const textMatchGuidelines = `
• Treat user-provided text filters as case-insensitive.
  – For free-text names (people / companies), use ILIKE with %wildcards (e.g., \`COL ILIKE '%text%'\`).
  – For code-like fields (IDs, SKUs, product numbers) compare case-insensitive (e.g., \`UPPER(COL) = UPPER('CODE')\`).
• If a user text fragment could match multiple name columns, apply an OR across those columns that exist in the tables you select.
• Avoid over-restricting: prefer partial matches unless the user explicitly says "exact".
${nameColsHintLines ? '• ' + nameColsHintLines : ''}
${codeHintLines ? '• ' + codeHintLines : ''}
`.trim();

    /* ───── 4. decide SQL source ─────────────────────────────── */
    let sqlQuery;
    let chosenTables = [];
    const isUserGeneratedQuery = Boolean(queryInput);

    console.log('QUERY MODE        :', isUserGeneratedQuery ? 'USER SQL' : 'AI');

    if (isUserGeneratedQuery) {
      /* A) user provided SQL directly */
      sqlQuery = queryInput;
      chosenTables = requestedTables;
      console.log('USER SQL RECEIVED :', sqlQuery);

    } else {
      /* B) AI path – natural language question */
      console.log('NATURAL LANGUAGE Q:', question);

      const dateHintLines = Object.entries(dateStats)
        .map(([tbl, s]) => `${tbl}.${s.dateCol} ranges ${s.MIN_DATE} → ${s.MAX_DATE}`)
        .join('\n');

      const combinedPrompt = `
You are a Snowflake SQL expert and data architect.
You MUST generate *read-only* SQL (SELECT-only); no DDL, no writes.
Follow all schema & matching rules. Output valid Snowflake SQL.

<business_question>
${question}
</business_question>

<available_schema>
${Object.entries(schemaMap).map(([tbl, meta]) =>
        `TABLE: ${tbl}
PURPOSE: ${meta.description}
COLUMNS: ${meta.columns.map(c => `${c.column_name} (${c.data_type})`).join(', ')}`).join('\n\n')}
</available_schema>

<additional_guidelines>
• Whenever the user requests a “top N …”, “top-10 …”, “top customers”, etc.:
  – Build the aggregate normally.
  – **Exclude** any groups where the ranking metric is NULL
    (e.g. \`HAVING metric IS NOT NULL\`, or \`COALESCE(metric,0)\` if zero is acceptable).
  – Sort the results in descending order of that metric.
  – Apply \`LIMIT N\` and ensure exactly N non-NULL rows are returned.
</additional_guidelines>

<text_matching_rules>
${textMatchGuidelines}
</text_matching_rules>
${dateHintLines ? `\n<data_hints>\n${dateHintLines}\n</data_hints>` : ''}

${queryPrompt ? `\n<additional_guidelines>\n${queryPrompt}\n</additional_guidelines>` : ''}
`.trim();

      // console.log('AI PROMPT FULL    :\n', combinedPrompt); // uncomment for debug
      console.log('AI PROMPT LENGTH  :', combinedPrompt.length);

      // ★ NEW system message to enforce read-only + allowlist
      const systemMsg = {
        role: 'system',
        content: `
You generate Snowflake SQL.
Allowed tables: ${requestedTables.join(', ')}.
Do NOT reference tables outside this allowlist.
Only SELECT queries; no multi-statement; no writes.
Return JSON through the function call as specified.`.trim()
      };

      const userMsg = { role: 'user', content: combinedPrompt };

      // const llmResp = await openai.chat.completions.create({ ... ORIGINAL ... });
      const llmResp = await openai.chat.completions.create({         // ★ NEW
        model: 'gpt-4o-mini',
        temperature: 0.1,
        max_tokens: 2000,
        messages: [systemMsg, userMsg],                              // ★ NEW
        tools: [{
          type: 'function',
          function: {
            name: 'generate_snowflake_query',
            description: 'Analyse schema, pick tables, return SQL',
            parameters: {
              type: 'object',
              properties: {
                selected_tables: { type: 'array', items: { type: 'string' } },
                reasoning: { type: 'string' },
                query: { type: 'string' }
              },
              required: ['selected_tables', 'reasoning', 'query'],
            },
          },
        }],
        tool_choice: { type: 'function', function: { name: 'generate_snowflake_query' } },
      });

      const toolCall = llmResp.choices?.[0]?.message?.tool_calls?.[0];
      console.log('AI TOOLCALL RAW   :', toolCall?.function?.arguments);

      if (!toolCall) throw new Error('LLM omitted tool call');

      let parsed;
      try {
        parsed = JSON.parse(toolCall.function.arguments);
      } catch (e) {
        console.error('AI PARSE ERROR    :', e);
        throw new Error('LLM tool call JSON parse failed');
      }
      console.log('AI PARSED         :', parsed);

      const { selected_tables, reasoning, query } = parsed;
      chosenTables = selected_tables;
      sqlQuery = query;

      console.log('AI SELECTED TABLES:', selected_tables);
      console.log('AI REASONING      :', reasoning);
      console.log('AI SQL            :', sqlQuery);

      /* -------------------------------------------------------------- */
      /* ★ NEW: light allowlist validation (warn-only by default)       */
      /* -------------------------------------------------------------- */
      const STRICT_ENFORCE = false;
      const reqSetUpper = new Set(requestedTables.map(t => t.toUpperCase()));
      const tblMatches = [];
      const reTbl = /\b(?:FROM|JOIN)\s+([A-Z0-9_."`]+)/gi;
      let mt;
      while ((mt = reTbl.exec(sqlQuery)) !== null) {
        const raw = mt[1].replace(/["`]/g, '');
        const upper = raw.split('.')[0].toUpperCase();
        tblMatches.push(upper);
      }
      const bad = tblMatches.filter(t => !reqSetUpper.has(t));
      if (bad.length) {
        const msg = `AI query references unauthorized tables: ${bad.join(', ')}`;
        if (STRICT_ENFORCE) {
          console.error('AI TABLE VIOLATION:', msg);
          throw new Error(msg);
        } else {
          console.warn('AI TABLE VIOLATION (warn-only):', msg);
        }
      }
    }

    /* ───── 5. run the SQL ───────────────────────────────────── */
    console.log('EXECUTING SQL …');
    let raw = await executeQuery(conn, sqlQuery);
    console.log('SQL ROWS          :', raw.length);

    /* zero-row relax logic unchanged … */
    /* ---------------------------------------------------------------- */
    /* ★ NEW ZERO-ROW RECOVERY                                         */
    /* ---------------------------------------------------------------- */
    let relaxInfo = null;
    if (!raw.length) {
      try {
        // adapter: executor wrapper
        const executor = (sql) => executeQuery(conn, sql);
        relaxInfo = await relaxOnZeroRowsSnowflake({ sql: sqlQuery, schemaMap, executor });
        if (relaxInfo) {
          raw = relaxInfo.rows;
          sqlQuery = relaxInfo.sql;
          console.log(`RELAX APPLIED     : ${relaxInfo.stage} (${relaxInfo.reason})`);
        } else {
          console.log('RELAX RESULT      : no recovery; keeping original zero-row result.');
        }
      } catch (e) {
        console.warn('RELAX PIPE ERROR  :', e.message);
      }
    }

    const rows = raw.filter(r => Object.values(r).some(v => v != null)).slice(0, 1000);
    console.log('RETURN ROWS       :', rows.length);

    const domoResult = {
      // columns: Object.keys(rows[0] || {}).map(name => ({ name })),
      columns: applyColumnFormatting(                               // ← format
        Object.keys(rows[0] || {}).map(name => ({ name }))
      ),
      rows: rows.map(r => Object.values(r)),
    };

    /* column formatting unchanged … */

    /* ───── 6. respond ───────────────────────────────────────── */
    console.log('SUCCESS → returning JSON');
    res.json({
      domoResult,
      query: sqlQuery,
      completion_tokens: 0,
      prompt_tokens: 0,
      assetIds: meta.assetIds,
      platform,
      isUserGeneratedQuery,
      ...(chosenTables.length && !isUserGeneratedQuery && { aiSelectedTables: chosenTables }),
      ...(relaxInfo && { queryRelaxedFrom: relaxInfo.stage })  // ★ NEW telemetry
    });

  } catch (err) {
    console.error('askQuestionForSnowflake ERROR:', err);
    res.status(500).json({ error: err.message || 'Internal Server Error' });
  } finally {
    if (conn) conn.destroy?.();
    console.log('askQuestionForSnowflake ⏱', Date.now() - t0, 'ms');
  }
};




/******************************************************************
 *    ASK and RECOMMENDED Functions FOR MYSQL
 ******************************************************************/


/* ────────────────────────────────────────────────────────────────── */
/* 1.  getMysqlMetadata                                              */
/* ────────────────────────────────────────────────────────────────── */
async function getMysqlMetadata(dashboardId, assetIds = null, tables = null) {
  let resolvedAssetIds, tableNames,
    queryPrompt, summaryPrompt, graphPrompt, platform;

  /* ───── mode 1: dashboard ───────── */
  if (dashboardId) {
    const br = await getAssetMetadata(dashboardId);         // {assetIds, platform, …}
    if (br.platform.toLowerCase() !== 'mysql')
      throw new Error(`Dashboard ${dashboardId} is backed by ${br.platform}, not MySQL`);

    resolvedAssetIds = br.assetIds;
    resolvedAssetIds = normaliseIdArray(resolvedAssetIds);                     // array
    queryPrompt = br.queryPrompt;
    summaryPrompt = br.summaryPrompt;
    graphPrompt = br.graphPrompt;
    tableNames = null;                                   // filled later
    platform = br.platform;
  }

  /* ───── mode 2: direct assets ───── */
  else if (Array.isArray(assetIds) && assetIds.length) {
    resolvedAssetIds = assetIds;
    resolvedAssetIds = normaliseIdArray(resolvedAssetIds);

    /* ─── RULE ───
       • multi-asset   → ignore caller table hints
       • single-asset  → honour a single-name override            */
    tableNames =
      assetIds.length === 1 &&
        Array.isArray(tables) &&
        tables.length === 1
        ? tables
        : null;

    queryPrompt = summaryPrompt = graphPrompt = null;
    platform = 'MySQL';
  } else {
    throw new Error(
      'Invalid parameters. Provide dashboardId OR a non-empty assetIds[] array'
    );
  }

  /* ─── pull connection info for every asset ───────────────────── */
  return new Promise((resolve, reject) => {
    const conn =
      connectionProvider.mysqlConnectionStringProvider.getMysqlConnection();

    const placeholders = resolvedAssetIds.map(() => '?').join(',');   // (?, ?, …)

    const sql = `
      SELECT  m.database_name,
              m.table_name          AS tableName,
              m.table_description   AS tableDescription,   -- NEW
              c.id                  AS mysql_config_id,
              c.host,
              c.username,
              c.password
      FROM    mysql_table_asset m
      JOIN    mysql_config      c ON c.id = m.mysql_config_id
      WHERE   m.id IN (${placeholders})
    `;

    conn.query(sql, resolvedAssetIds, (err, rows) => {
      connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(conn);
      if (err) return reject(err);
      if (!rows.length)
        return reject(
          new Error(`No MySQL asset found for id IN (${resolvedAssetIds.join(',')})`)
        );

      /* ensure all rows share the same host / db / config */
      const [first] = rows;
      const sameEnv = rows.every(
        r =>
          r.database_name === first.database_name &&
          r.mysql_config_id === first.mysql_config_id &&
          r.host === first.host
      );
      if (!sameEnv)
        return reject(
          new Error('Assets point to different hosts or databases – not supported')
        );

      /* ─── build rich table list w/ description ─────────── */
      let finalTables;
      if (tableNames && tableNames.length) {
        finalTables = tableNames.map(name => ({ name, description: null }));
      } else {
        finalTables = rows.map(r => ({
          name: r.tableName,
          description: r.tableDescription || null
        }));
        tableNames = finalTables.map(t => t.name);   // back-fill for dashboard flow
      }

      resolve({
        assetIds: resolvedAssetIds,
        platform,
        queryPrompt,
        summaryPrompt,
        graphPrompt,
        dataset: first.database_name,

        /* Back-compat */
        tables_names: tableNames,

        /* Rich list */
        tables: finalTables,

        mysql_config_id: first.mysql_config_id,
        host: first.host,
        username: first.username,
        password: first.password
      });
    });
  });
}


/* ────────────────────────────────────────────────────────────────── */
/* 2.  getRecommendedQuestionsForMysql                               */
/* ────────────────────────────────────────────────────────────────── */
exports.getRecommendedQuestionsForMysql = async (req, res) => {
  let { dashboardId, assetIds, assetId, tables, table } = req.body;

  /* legacy coercion */
  if (!assetIds && assetId) assetIds = [assetId];
  if (!tables && table) tables = [table];

  /* flatten accidental [[id]] */
  // if (Array.isArray(assetIds) &&
  //   assetIds.length === 1 &&
  //   Array.isArray(assetIds[0])) {
  //   assetIds = assetIds[0];
  // }

  assetIds = normaliseIdArray(assetIds ?? assetId);
  tables = normaliseIdArray(tables ?? table);

  const multiMode = Array.isArray(assetIds) && assetIds.length;
  if (!dashboardId && !multiMode)
    return res.status(400).json({
      error: 'Invalid request. Provide dashboardId OR assetId/assetIds[]'
    });

  let meta, conn;
  try {
    /* 1. metadata */
    const tableArg =
      multiMode && assetIds.length > 1 ? null : tables || null;

    meta = dashboardId
      ? await getMysqlMetadata(dashboardId)
      : await getMysqlMetadata(null, assetIds, tableArg);

    const {
      dataset,
      tables_names: tableNames,      // array
      tables: richTables,            // [{name,description}]
      host,
      mysql_config_id
    } = meta;

    /* 2. connect */
    conn = await exports.createMysqlConnection(mysql_config_id, host, dataset);

    /* 2a. column catalogue for all tables */
    const groupedCols = {};
    for (const tbl of tableNames) {
      const cols = await new Promise((resolve, reject) => {
        conn.query('SHOW COLUMNS FROM ??', [tbl], (e, rows) =>
          e ? reject(e) : resolve(rows)
        );
      });
      groupedCols[tbl] = cols.map(c => ({
        column_name: c.Field,
        data_type: c.Type
      }));
    }

    /* 2b. data samples (first 100 rows) */
    const dataSample = {};
    for (const tbl of tableNames) {
      dataSample[tbl] = await new Promise((resolve, reject) => {
        conn.query('SELECT * FROM ?? LIMIT 100', [tbl], (e, rows) =>
          e ? reject(e) : resolve(rows)
        );
      });
    }

    /* 2c. combine into tableMeta with description */
    const tableMeta = {};
    richTables.forEach(({ name, description }) => {
      tableMeta[name] = {
        description: description || '',
        columns: groupedCols[name] || []
      };
    });

    /* 3. OpenAI prompt */
    const prompt = `
You are an experienced data analyst. Listed below are MySQL tables, their purposes, and column details.

Tables metadata:
${JSON.stringify(tableMeta, null, 2)}

Small data samples (≤100 rows each):
${JSON.stringify(dataSample, null, 2)}

Propose exactly **four** valuable, high-level analytical questions a business stakeholder could ask about this data.

Return only:
{"recommended_questions":["Q1","Q2","Q3","Q4"]}
`.trim();

    const ai = await openai.chat.completions.create({
      model: 'gpt-4o-mini',
      messages: [{ role: 'user', content: prompt }],
      max_tokens: 500
    });

    /* Safe JSON extraction */
    function extractJson(str) {
      const m = str.match(/{[\s\S]*}/);
      return m ? m[0] : null;
    }

    let recommendedQuestions = [];
    const gptText = ai.choices[0].message.content;
    const jsonStr = extractJson(gptText);

    if (jsonStr) {
      try {
        const parsed = JSON.parse(jsonStr);
        if (Array.isArray(parsed.recommended_questions))
          recommendedQuestions = parsed.recommended_questions;
      } catch (e) {
        console.error('OpenAI JSON parse error:', e.message);
      }
    } else {
      console.error('No JSON block in GPT output');
    }

    /* 4. success */
    return res.json({
      suggestedQuestions: recommendedQuestions,
      table_info: tableMeta,
      data_sample: dataSample
    });

  } catch (err) {
    console.error('getRecommendedQuestionsForMysql:', err);
    return res.status(500).json({ error: err.message || 'Internal Server Error' });
  } finally {
    if (conn) conn.end();
  }
};


/* ────────────────────────────────────────────────────────────────── */
/* 3.  askQuestionForMysql                                           */
/* ────────────────────────────────────────────────────────────────── */
// exports.askQuestionForMysql = async (req, res) => {
//   /* ───── 0. unpack + normalise legacy keys ───────────────────── */
//   let {
//     dashboardId,
//     assetIds,
//     assetId,
//     tables,
//     table,
//     question,
//     queryInput
//   } = req.body;

//   // if (!assetIds && assetId != null) assetIds = [assetId];
//   // if (!tables && table) tables = [table];

//   // /* flatten accidental nesting */
//   // if (Array.isArray(assetIds) &&
//   //   assetIds.length === 1 &&
//   //   Array.isArray(assetIds[0])) {
//   //   assetIds = assetIds[0];
//   // }

//   assetIds = normaliseIdArray(assetIds ?? assetId);
//   // tables = normaliseIdArray(tables ?? table);
//   tables = normaliseFlatArray(tables ?? table);

//   const multiMode = Array.isArray(assetIds) && assetIds.length;

//   if (!dashboardId && !multiMode)
//     return res.status(400).json({ error: 'Provide dashboardId OR assetId/assetIds[]' });

//   if (!question && !queryInput)
//     return res.status(400).json({ error: 'Either question or queryInput is required' });

//   /* ───── 1. resolve metadata ───────────────────────────────── */
//   let meta, conn;
//   let prompt_tokens = 0, completion_tokens = 0;

//   try {
//     const tableArg =
//       multiMode && assetIds.length > 1 ? null : tables || null;

//     meta = dashboardId
//       ? await getMysqlMetadata(dashboardId)
//       : await getMysqlMetadata(null, assetIds, tableArg);

//     const {
//       dataset,
//       queryPrompt,
//       host,
//       mysql_config_id,
//       tables_names: tableNames,
//       tables: richTables,
//       assetIds: resolvedAssetIds,
//       platform
//     } = meta;

//     /* ─── decide table list ─────────────────────────────────── */
//     const targetTables =
//       (multiMode && assetIds.length > 1)
//         ? tableNames
//         : (tables?.length ? tables : tableNames);

//     if (!targetTables.length) throw new Error('No table names resolved');

//     /* ───── 2. connect ─────────────────────────────────────── */
//     conn = await exports.createMysqlConnection(mysql_config_id, host, dataset);

//     /* ───── 3. pull schema + date stats ────────────────────── */
//     const schemaMap = {};
//     for (const tbl of targetTables) {
//       const cols = await new Promise((resolve, reject) => {
//         conn.query('SHOW COLUMNS FROM ??', [tbl], (e, rows) =>
//           e ? reject(e) : resolve(rows)
//         );
//       });
//       const desc =
//         richTables.find(r => r.name.toUpperCase() === tbl.toUpperCase())
//           ?.description || '(no description provided)';
//       schemaMap[tbl] = {
//         description: desc,
//         columns: cols.map(c => ({
//           column_name: c.Field,
//           data_type: c.Type
//         }))
//       };
//     }

//     const dateStats = {};
//     for (const [tbl, info] of Object.entries(schemaMap)) {
//       const dateCol =
//         info.columns.find(c => /^(date|datetime|timestamp)/i.test(c.data_type))
//           ?.column_name;
//       if (!dateCol) continue;
//       try {
//         const [row] = await new Promise((resolve, reject) => {
//           conn.query(
//             `SELECT MIN(${dateCol}) AS min_d, MAX(${dateCol}) AS max_d FROM \`${tbl}\``,
//             (e, rows) => e ? reject(e) : resolve(rows)
//           );
//         });
//         if (row && row.min_d != null && row.max_d != null)
//           dateStats[tbl] = { dateCol, MIN_DATE: row.min_d, MAX_DATE: row.max_d };
//       } catch (e) {
//         console.warn(`Date stats fetch failed for ${tbl}`, e.message);
//       }
//     }

//     /* ───── 4. decide SQL source ───────────────────────────── */
//     let sqlQuery, isUserGeneratedQuery = false, chosenTables = [];

//     if (queryInput && queryInput.trim()) {
//       sqlQuery = queryInput.trim();
//       isUserGeneratedQuery = true;
//       chosenTables = targetTables;
//     } else {
//       const dateHintLines = Object.entries(dateStats)
//         .map(([t, s]) => `${t}.${s.dateCol} ranges ${s.MIN_DATE} → ${s.MAX_DATE}`)
//         .join('\n');

//       const prompt = `
//         You are a MySQL SQL expert and data architect.

//         **Business question**
//         "${question}"

//         **Available database schema**
//         ${Object.entries(schemaMap)
//           .map(([tbl, meta]) =>
//             `TABLE: ${tbl}
//         PURPOSE: ${meta.description}
//         COLUMNS: ${meta.columns.map(c => `${c.column_name} (${c.data_type})`).join(', ')}`)
//           .join('\n\n')}

//         ${dateHintLines ? `**Data availability hints**\n${dateHintLines}\n` : ''}

//         Your task:
//         1. Decide which tables are STRICTLY REQUIRED to answer the question
//         2. Generate the optimal MySQL SQL query using ONLY those tables
//         3. Smartly join tables when necessary
//         4. Prefer latest-period logic over "= CURDATE()" unless the user explicitly says "today"
//         5. Return JSON only via the given function.

//         ${queryPrompt ? `Additional guidelines:\n${queryPrompt}` : ''}

//         IMPORTANT: Use only the tables and columns listed above.
//         `.trim();

//       const ai = await openai.chat.completions.create({
//         model: 'gpt-4o-mini',
//         temperature: 0.1,
//         max_tokens: 1500,
//         messages: [{ role: 'user', content: prompt }],
//         tools: [{
//           type: 'function',
//           function: {
//             name: 'generate_mysql_query',
//             description: 'Selects required tables and returns query',
//             parameters: {
//               type: 'object',
//               properties: {
//                 selected_tables: { type: 'array', items: { type: 'string' } },
//                 reasoning: { type: 'string' },
//                 query: { type: 'string' }
//               },
//               required: ['selected_tables', 'reasoning', 'query']
//             }
//           }
//         }],
//         tool_choice: { type: 'function', function: { name: 'generate_mysql_query' } }
//       });

//       prompt_tokens = ai.usage.prompt_tokens;
//       completion_tokens = ai.usage.completion_tokens;

//       const call = ai.choices?.[0]?.message?.tool_calls?.[0];
//       if (!call) throw new Error('LLM did not return function output');

//       const { selected_tables, reasoning, query } =
//         JSON.parse(call.function.arguments);

//       console.log('AI TABLE SELECTION:', selected_tables);
//       console.log('AI REASONING      :', reasoning);
//       console.log('AI SQL            :', query);

//       /* validation */
//       if (!Array.isArray(selected_tables) || !selected_tables.length)
//         throw new Error('LLM returned empty selected_tables');

//       const upperAvail = Object.keys(schemaMap).map(t => t.toUpperCase());
//       const invalid = selected_tables.filter(
//         t => !upperAvail.includes(t.toUpperCase())
//       );
//       if (invalid.length)
//         throw new Error(`LLM selected unknown tables: ${invalid.join(',')}`);

//       const lowerSQL = query.toLowerCase();
//       if (!selected_tables.some(t => lowerSQL.includes(t.toLowerCase())))
//         throw new Error('Generated SQL does not mention selected tables');

//       const leaked = upperAvail.some(av =>
//         lowerSQL.includes(av.toLowerCase()) &&
//         !selected_tables.some(sel => sel.toUpperCase() === av)
//       );
//       if (leaked)
//         throw new Error('SQL references table outside selected_tables');

//       chosenTables = selected_tables;
//       sqlQuery = query;
//     }

//     /* ───── 5. execute & zero-row retry ───────────────────── */
//     let raw = await new Promise((resolve, reject) =>
//       conn.query(sqlQuery, (e, rows) => e ? reject(e) : resolve(rows))
//     );

//     /* zero-row retry block unchanged … */

//     const rows = raw
//       .filter(r => Object.values(r).some(v => v != null))
//       .slice(0, 1000);

//     const domoResult = {
//       // columns: Object.keys(rows[0] || {}).map(name => ({ name })),
//       columns: applyColumnFormatting(                               // ← format
//         Object.keys(rows[0] || {}).map(name => ({ name }))
//       ),
//       rows: rows.map(r => Object.values(r))
//     };
//     if (domoResult.columns.length)
//       domoResult.columns = applyColumnFormatting(domoResult.columns);

//     /* ───── 6. respond ───────────────────────────────────── */
//     return res.json({
//       domoResult,
//       query: sqlQuery,
//       completion_tokens,
//       prompt_tokens,
//       assetIds: resolvedAssetIds,
//       platform,
//       isUserGeneratedQuery,
//       ...(chosenTables.length && !isUserGeneratedQuery && {
//         aiSelectedTables: chosenTables
//       })
//     });

//   } catch (err) {
//     console.error('askQuestionForMysql:', err);
//     res.status(500).json({ error: err.message || 'Internal Server Error' });

//   } finally {
//     if (conn) conn.end();
//   }
// };


exports.askQuestionForMysql = async (req, res) => {
  /* ───── 0. unpack + normalise legacy keys ───────────────────── */
  let {
    dashboardId,
    assetIds,
    assetId,
    tables,
    table,
    question,
    queryInput
  } = req.body;

  // if (!assetIds && assetId != null) assetIds = [assetId];
  // if (!tables && table) tables = [table];

  // /* flatten accidental nesting */
  // if (Array.isArray(assetIds) &&
  //   assetIds.length === 1 &&
  //   Array.isArray(assetIds[0])) {
  //   assetIds = assetIds[0];
  // }

  assetIds = normaliseIdArray(assetIds ?? assetId);
  // tables = normaliseIdArray(tables ?? table);
  tables = normaliseFlatArray(tables ?? table);

  const multiMode = Array.isArray(assetIds) && assetIds.length;

  if (!dashboardId && !multiMode)
    return res.status(400).json({ error: 'Provide dashboardId OR assetId/assetIds[]' });

  if (!question && !queryInput)
    return res.status(400).json({ error: 'Either question or queryInput is required' });

  /* ───── 1. resolve metadata ───────────────────────────────── */
  let meta, conn;
  let prompt_tokens = 0, completion_tokens = 0;

  try {
    const tableArg =
      multiMode && assetIds.length > 1 ? null : tables || null;

    meta = dashboardId
      ? await getMysqlMetadata(dashboardId)
      : await getMysqlMetadata(null, assetIds, tableArg);

    const {
      dataset,
      queryPrompt,
      host,
      mysql_config_id,
      tables_names: tableNames,
      tables: richTables,
      assetIds: resolvedAssetIds,
      platform
    } = meta;

    /* ─── decide table list ─────────────────────────────────── */
    const targetTables =
      (multiMode && assetIds.length > 1)
        ? tableNames
        : (tables?.length ? tables : tableNames);

    if (!targetTables.length) throw new Error('No table names resolved');

    /* ───── 2. connect ─────────────────────────────────────── */
    conn = await exports.createMysqlConnection(mysql_config_id, host, dataset);

    /* small async wrapper for convenience ----------------------------------- */
    const execMysql = (sql) => new Promise((resolve, reject) => {
      conn.query(sql, (e, rows) => e ? reject(e) : resolve(rows));
    });

    /* ───── 3. pull schema + date stats ────────────────────── */
    const schemaMap = {};
    for (const tbl of targetTables) {
      const cols = await new Promise((resolve, reject) => {
        conn.query('SHOW COLUMNS FROM ??', [tbl], (e, rows) =>
          e ? reject(e) : resolve(rows)
        );
      });
      const desc =
        richTables.find(r => r.name.toUpperCase() === tbl.toUpperCase())
          ?.description || '(no description provided)';
      schemaMap[tbl] = {
        description: desc,
        columns: cols.map(c => ({
          column_name: c.Field,
          data_type: c.Type
        }))
      };
    }

    const dateStats = {};
    for (const [tbl, info] of Object.entries(schemaMap)) {
      const dateCol =
        info.columns.find(c => /^(date|datetime|timestamp)/i.test(c.data_type))
          ?.column_name;
      if (!dateCol) continue;
      try {
        const [row] = await new Promise((resolve, reject) => {
          conn.query(
            `SELECT MIN(${dateCol}) AS min_d, MAX(${dateCol}) AS max_d FROM \`${tbl}\``,
            (e, rows) => e ? reject(e) : resolve(rows)
          );
        });
        if (row && row.min_d != null && row.max_d != null)
          dateStats[tbl] = { dateCol, MIN_DATE: row.min_d, MAX_DATE: row.max_d };
      } catch (e) {
        console.warn(`Date stats fetch failed for ${tbl}`, e.message);
      }
    }

    /* ---------------------------------------------------------------- */
    /* ★ NEW: dynamic matching context derived from question & schema   */
    /* ---------------------------------------------------------------- */
    const codeTokens = extractLikelyCodeTokens(question || '');
    console.log('MYSQL AI CODE TOKENS    :', codeTokens);

    const allNameCols = getLikelyNameColumns(schemaMap).map(x => `${x.tbl}.${x.col}`);
    console.log('MYSQL AI NAME COLS      :', allNameCols);

    const codeHintLines = codeTokens.length
      ? codeTokens.map(ct => `User mentioned code ${ct}; treat code comparisons as case-insensitive.`).join('\n')
      : '';

    const nameColsHintLines = allNameCols.length
      ? `Candidate name columns: ${allNameCols.join(', ')}`
      : '';

    const textMatchGuidelines = `
• Treat user-provided text filters as case-insensitive.
  – For free-text names, use LOWER(col) LIKE '%lower(text)%' wildcard matching.
  – For code-like IDs/SKUs, compare case-insensitive using UPPER(col) = UPPER('CODE').
• If text could match multiple name columns, OR across them.
• Avoid over-restricting unless the user requests an exact match.
${nameColsHintLines ? '• ' + nameColsHintLines : ''}
${codeHintLines ? '• ' + codeHintLines : ''}
`.trim();

    /* ───── 4. decide SQL source ───────────────────────────── */
    let sqlQuery, isUserGeneratedQuery = false, chosenTables = [];

    if (queryInput && queryInput.trim()) {
      sqlQuery = queryInput.trim();
      isUserGeneratedQuery = true;
      chosenTables = targetTables;
    } else {
      const dateHintLines = Object.entries(dateStats)
        .map(([t, s]) => `${t}.${s.dateCol} ranges ${s.MIN_DATE} → ${s.MAX_DATE}`)
        .join('\n');

      const prompt = `
        You are a MySQL SQL expert and data architect.

        **Business question**
        "${question}"

        **Available database schema**
        ${Object.entries(schemaMap)
          .map(([tbl, meta]) =>
            `TABLE: ${tbl}
        PURPOSE: ${meta.description}
        COLUMNS: ${meta.columns.map(c => `${c.column_name} (${c.data_type})`).join(', ')}`)
          .join('\n\n')}

        ${dateHintLines ? `**Data availability hints**\n${dateHintLines}\n` : ''}

        Your task:
        1. Decide which tables are STRICTLY REQUIRED to answer the question
        2. Generate the optimal MySQL SQL query using ONLY those tables
        3. Smartly join tables when necessary
        4. Prefer latest-period logic over "= CURDATE()" unless the user explicitly says "today"
        5. Return JSON only via the given function.

        ${queryPrompt ? `Additional guidelines:\n${queryPrompt}` : ''}

        IMPORTANT: Use only the tables and columns listed above.
        `.trim();

      /* ★ NEW: augment prompt with resilient matching rules */
      const prompt_aug = `${prompt}

        ## Text Matching Rules
        ${textMatchGuidelines}
      `;

      /* ★ NEW systemMsg for allowlist + read-only */
      const systemMsg = {
        role: 'system',
        content: `
You generate MySQL SQL.
Allowed tables: ${targetTables.join(', ')}.
SELECT-only. No DDL. No writes. No multi-statement.
Return JSON via function call.`.trim()
      };

      // const ai = await openai.chat.completions.create({ model:'gpt-4o-mini', messages:[{role:'user',content:prompt}], ... });
      const ai = await openai.chat.completions.create({                 // ★ NEW
        model: 'gpt-4o-mini',
        temperature: 0.1,
        max_tokens: 1500,
        messages: [systemMsg, { role: 'user', content: prompt_aug }],   // ★ NEW
        tools: [{
          type: 'function',
          function: {
            name: 'generate_mysql_query',
            description: 'Selects required tables and returns query',
            parameters: {
              type: 'object',
              properties: {
                selected_tables: { type: 'array', items: { type: 'string' } },
                reasoning: { type: 'string' },
                query: { type: 'string' }
              },
              required: ['selected_tables', 'reasoning', 'query']
            }
          }
        }],
        tool_choice: { type: 'function', function: { name: 'generate_mysql_query' } }
      });

      prompt_tokens = ai.usage.prompt_tokens;
      completion_tokens = ai.usage.completion_tokens;

      const call = ai.choices?.[0]?.message?.tool_calls?.[0];
      if (!call) throw new Error('LLM did not return function output');

      const { selected_tables, reasoning, query } =
        JSON.parse(call.function.arguments);

      console.log('AI TABLE SELECTION:', selected_tables);
      console.log('AI REASONING      :', reasoning);
      console.log('AI SQL            :', query);

      /* validation */
      if (!Array.isArray(selected_tables) || !selected_tables.length)
        throw new Error('LLM returned empty selected_tables');

      const upperAvail = Object.keys(schemaMap).map(t => t.toUpperCase());
      const invalid = selected_tables.filter(
        t => !upperAvail.includes(t.toUpperCase())
      );
      if (invalid.length)
        throw new Error(`LLM selected unknown tables: ${invalid.join(',')}`);

      const lowerSQL = query.toLowerCase();
      if (!selected_tables.some(t => lowerSQL.includes(t.toLowerCase())))
        throw new Error('Generated SQL does not mention selected tables');

      const leaked = upperAvail.some(av =>
        lowerSQL.includes(av.toLowerCase()) &&
        !selected_tables.some(sel => sel.toUpperCase() === av)
      );
      if (leaked)
        throw new Error('SQL references table outside selected_tables');

      chosenTables = selected_tables;
      sqlQuery = query;
    }

    /* ───── 5. execute & zero-row retry ───────────────────── */
    let raw = await new Promise((resolve, reject) =>
      conn.query(sqlQuery, (e, rows) => e ? reject(e) : resolve(rows))
    );

    /* zero-row retry block unchanged … */
    /* ---------------------------------------------------------------- */
    /* ★ NEW ZERO-ROW RECOVERY (MySQL)                                  */
    /* ---------------------------------------------------------------- */
    let relaxInfo = null;
    if (!raw.length) {
      try {
        const executor = (sql) => execMysql(sql);
        relaxInfo = await relaxOnZeroRowsMysql({ sql: sqlQuery, schemaMap, executor });
        if (relaxInfo) {
          raw = relaxInfo.rows;
          sqlQuery = relaxInfo.sql;
          console.log(`RELAX (MYSQL) APPLIED : ${relaxInfo.stage} (${relaxInfo.reason})`);
        } else {
          console.log('RELAX (MYSQL) RESULT  : no recovery; keeping zero-row result.');
        }
      } catch (e) {
        console.warn('RELAX (MYSQL) ERROR   :', e.message);
      }
    }

    const rows = raw
      .filter(r => Object.values(r).some(v => v != null))
      .slice(0, 1000);

    const domoResult = {
      // columns: Object.keys(rows[0] || {}).map(name => ({ name })),
      columns: applyColumnFormatting(                               // ← format
        Object.keys(rows[0] || {}).map(name => ({ name }))
      ),
      rows: rows.map(r => Object.values(r))
    };
    if (domoResult.columns.length)
      domoResult.columns = applyColumnFormatting(domoResult.columns);

    /* ───── 6. respond ───────────────────────────────────── */
    return res.json({
      domoResult,
      query: sqlQuery,
      completion_tokens,
      prompt_tokens,
      assetIds: resolvedAssetIds,
      platform,
      isUserGeneratedQuery,
      ...(chosenTables.length && !isUserGeneratedQuery && {
        aiSelectedTables: chosenTables
      }),
      ...(relaxInfo && { queryRelaxedFrom: relaxInfo.stage })          // ★ NEW telemetry
    });

  } catch (err) {
    console.error('askQuestionForMysql:', err);
    res.status(500).json({ error: err.message || 'Internal Server Error' });

  } finally {
    if (conn) conn.end();
  }
};


/******************************************************************
 *   ASK and RECOMMENDED Functions FOR EXCEL
 ******************************************************************/



async function getExcelMetadata(dashboardId = null, assetId = null, tableName = null) {
  // ────────────── 1.  Decide which lookup path we’re on ──────────────
  if (!dashboardId && !assetId) {
    throw new Error('getExcelMetadata: either dashboardId or assetId is required');
  }

  // Helper to read the excel_table_asset row and shape the response
  const fetchAssetRow = (id, prompts = {}) =>
    new Promise((resolve, reject) => {
      const conn = connectionProvider.mysqlConnectionStringProvider.getMysqlConnection();
      const sql = `
        SELECT
          s3_key,
          table_name AS tables_name
        FROM excel_table_asset
        WHERE id = ?`;
      conn.query(sql, [id], (err, rows) => {
        connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(conn);
        if (err) return reject(err);
        if (!rows.length)
          return reject(new Error(`No Excel asset found for asset_id=${id}`));
        const r = rows[0];
        resolve({
          dataset: 'Excel',
          assetId: id,
          platform: 'Excel',
          schema_name: null,
          tables_name: r.tables_name,
          queryPrompt: prompts.queryPrompt ?? null,
          summaryPrompt: prompts.summaryPrompt ?? null,
          graphPrompt: prompts.graphPrompt ?? null,
          s3_key: r.s3_key,
        });
      });
    });

  // ────────────── 2.  Dashboard-centric lookup ──────────────
  if (dashboardId) {
    const br = await getAssetMetadata(dashboardId);   // domain helper you already have
    if (br.platform.toLowerCase() !== 'excel') {
      throw new Error(`Dashboard ${dashboardId} is backed by ${br.platform}, not Excel`);
    }
    return fetchAssetRow(br.assetId, br);             // preserve the dashboard’s prompts
  }

  // ────────────── 3.  Asset-centric lookup ──────────────
  return fetchAssetRow(assetId);                       // prompts are null in this path
}


const streamToBuffer = (stream) =>
  new Promise((resolve, reject) => {
    const chunks = [];
    stream.on('data', (chunk) => chunks.push(chunk));
    stream.on('error', reject);
    stream.on('end', () => resolve(Buffer.concat(chunks)));
  })


exports.recommendedQuestionsForExcel = async function (req, res) {
  const { dashboardId, assetId } = req.body;

  if (!dashboardId && !assetId) {
    return res.status(400).json({
      error: 'Invalid request. Provide either dashboardId or assetId'
    });
  }

  let meta;
  try {
    // ───────────────────── ❶  Metadata  ─────────────────────
    if (dashboardId) {
      meta = await getExcelMetadata(dashboardId);                 // dashboard mode
    } else {
      meta = await getExcelMetadata(null, assetId, null);         // asset mode ✔
    }

    const { s3_key, tables_name } = meta;

    // ─────────────────── ❷  Fetch file from S3  ──────────────
    const s3obj = await s3Client.send(new GetObjectCommand({
      Bucket: process.env.S3_BUCKET,
      Key: s3_key,
    }));
    const fileBuf = await streamToBuffer(s3obj.Body);
    const workbook = XLSX.read(fileBuf, { type: 'buffer' });
    const sheetName = workbook.SheetNames[0];
    const sheetData = XLSX.utils.sheet_to_json(workbook.Sheets[sheetName]);

    if (!sheetData.length) throw new Error('Excel sheet contains no data');

    const columns = Object.keys(sheetData[0]);
    const tableInfoArray = columns.map(c => ({ COLUMN_NAME: c, DATA_TYPE: 'TEXT' }));
    const dataSample = sheetData.slice(0, 100);

    // ──────────────────── ❸  GPT Prompt  ────────────────────
    const prompt = `
I have an Excel sheet (${tables_name}) with columns:
${JSON.stringify(tableInfoArray, null, 2)}

First 100 rows:
${JSON.stringify(dataSample, null, 2)}

Suggest 4 recommended data questions that can be asked based on this data.
Respond ONLY with:
{"recommended_questions":["Q1","Q2","Q3","Q4"]}.
Do not provide any additional content or explanation beyond the JSON.
CRITICAL: Don't use the exact column name in questions as those can be ambiguous, keep the questions generic.`;

    const gptResp = await openai.chat.completions.create({
      model: 'gpt-4o-mini',
      messages: [{ role: 'user', content: prompt }],
      max_tokens: 500,
    });

    let recommendedQuestions = [];
    try {
      recommendedQuestions = JSON.parse(
        gptResp.choices[0].message.content,
      ).recommended_questions;
    } catch { /* leave empty */ }

    // ──────────────────── ❹  Success  ──────────────────────
    return res.json({
      suggestedQuestions: recommendedQuestions,
      table_info: tableInfoArray,
      data_sample: dataSample,
    });
  } catch (err) {
    console.error('recommendedQuestionsForExcel:', err);
    return res.status(500).json({ error: err.message || 'Internal Server Error' });
  }
};



// exports.askQuestionForExcel = async function (req, res) {
//   const { dashboardId, assetId, table, question, queryInput } = req.body;

//   if (!dashboardId && !assetId)
//     return res.status(400).json({ error: 'Provide dashboardId OR assetId' });

//   // Either question OR queryInput must be provided
//   if (!question && !queryInput)
//     return res.status(400).json({ error: 'Either question or queryInput is required' });

//   let db;
//   let prompt_tokens = 0;
//   let completion_tokens = 0;
//   try {
//     /* 1. metadata & S3 --------------------------------------------- */
//     const meta = dashboardId
//       ? await getExcelMetadata(dashboardId)
//       : await getExcelMetadata(null, assetId, table);

//     const { s3_key, tables_name, queryPrompt, assetId: resolvedAssetId,   // NEW
//       platform } = meta;

//     /* ── normalise requested sheet name ──────────────────────────── */
//     const rawSheet = (table || tables_name || '').trim();
//     const sheetWanted = rawSheet.replace(/\.[^.]+$/, ''); // remove .csv/.xlsx/…

//     /* download ----------------------------------------------------- */
//     const obj = await s3Client.send(new GetObjectCommand({
//       Bucket: process.env.S3_BUCKET,
//       Key: s3_key
//     }));
//     const buf = await streamToBuffer(obj.Body);
//     const wb = XLSX.read(buf, { type: 'buffer' });

//     /* pick sheet – try requested, else first ----------------------- */
//     let sheetName = wb.SheetNames[0];           // default
//     if (sheetWanted) {
//       const found = wb.SheetNames.find(
//         s => s.toLowerCase() === sheetWanted.toLowerCase()
//       );
//       if (found) sheetName = found;
//     }

//     const data = XLSX.utils.sheet_to_json(wb.Sheets[sheetName]);
//     if (!data.length)
//       throw new Error(`Excel sheet "${sheetName}" is empty`);

//     /* ---- existing logic below is unchanged ----------------------- */

//     const toNum = v => {
//       if (typeof v === 'number') return v;
//       if (typeof v !== 'string') return v;
//       const n = parseFloat(v.replace(/[%$,]/g, '').replace(/\s+/g, ''));
//       return Number.isFinite(n) ? n : v;
//     };
//     data.forEach(r => Object.keys(r).forEach(c => (r[c] = toNum(r[c]))));

//     const cols = Object.keys(data[0]);
//     const tableName = sheetName.replace(/\W/g, '_') || 'excel_data';

//     db = new sqlite3.Database(':memory:');
//     await new Promise((res, rej) =>
//       db.run(
//         `CREATE TABLE ${tableName} (${cols.map(c => `"${c}" TEXT`).join(', ')})`,
//         e => (e ? rej(e) : res())
//       )
//     );
//     const ins = `INSERT INTO ${tableName} (${cols.map(c => `"${c}"`).join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`;
//     const st = db.prepare(ins);
//     data.forEach(r => st.run(cols.map(c => r[c] ?? '')));
//     st.finalize();

//     /* ❃  determine SQL source ---------------------------------------- */
//     let sqlQuery = null;
//     let isUserGeneratedQuery = false;

//     if (queryInput) {
//       /* Case 1: User is editing/providing a query directly */
//       sqlQuery = queryInput;
//       isUserGeneratedQuery = true;
//       console.log('Using provided query (editing mode)');
//     } else if (question) {
//       /* Case 2: User is asking a question (first time or new question) */
//       console.log('Generating query from question (new question mode)');

//       const schemaObj = Object.fromEntries(
//         cols.map(c => [c, { column_name: c, data_type: 'TEXT' }])
//       );

//       const prompt = `
// You have an in-memory SQLite table "${tableName}" (sheet "${sheetName}").
// Generate a query that answers:
// "${question}"

// Schema:
// ${JSON.stringify(schemaObj, null, 2)}

// ${queryPrompt ? `Guidelines:\n${queryPrompt}` : ''}
// Respond ONLY with: {"query":"SELECT ..."}.
// `;
//       const llm = await openai.chat.completions.create({
//         model: 'gpt-4o-mini',
//         messages: [{ role: 'user', content: prompt }],
//         tools: [{
//           type: 'function',
//           function: {
//             name: 'return_sql_query',
//             description: 'Returns SQL query.',
//             parameters: { type: 'object', properties: { query: { type: 'string' } }, required: ['query'] }
//           }
//         }],
//         tool_choice: { type: 'function', function: { name: 'return_sql_query' } },
//         max_tokens: 800
//       });

//       prompt_tokens = llm.usage.prompt_tokens;
//       completion_tokens = llm.usage.completion_tokens;

//       sqlQuery = JSON.parse(
//         llm.choices[0].message.tool_calls[0].function.arguments
//       ).query.replace(/your_table_name/gi, tableName);
//     }

//     const raw = await new Promise((res, rej) =>
//       db.all(sqlQuery, (e, rows) => e ? rej(e) : res(rows))
//     );
//     const rows = raw.filter(r => Object.values(r).some(v => v != null)).slice(0, 1000);

//     const domoResult = {
//       // columns: Object.keys(rows[0] || {}).map(name => ({ name })),
//       columns: applyColumnFormatting(                               // ← format
//         Object.keys(rows[0] || {}).map(name => ({ name }))
//       ),
//       rows: rows.map(r => Object.values(r))
//     };

//     /* semantic tagging */
//     if (domoResult.columns.length) {
//       domoResult.columns = applyColumnFormatting(domoResult.columns);
//     }

//     return res.json({
//       domoResult,
//       query: sqlQuery,
//       completion_tokens,
//       prompt_tokens,
//       assetId: resolvedAssetId,
//       platform,
//       isUserGeneratedQuery // Indicate whether this was from user editing or AI generation
//     });
//   } catch (err) {
//     console.error('askQuestionForExcel:', err);
//     res.status(500).json({ error: err.message || 'Internal Server Error' });
//   } finally {
//     if (db) db.close();
//   }
// };


////////////////////////////////////////////////////////////////
//// --------- Charts and Insight GLOBAL function -----------//////
////////////////////////////////////////////////////////////////


exports.askQuestionForExcel = async function (req, res) {
  const { dashboardId, assetId, table, question, queryInput } = req.body;

  if (!dashboardId && !assetId)
    return res.status(400).json({ error: 'Provide dashboardId OR assetId' });

  // Either question OR queryInput must be provided
  if (!question && !queryInput)
    return res.status(400).json({ error: 'Either question or queryInput is required' });

  let db;
  let prompt_tokens = 0;
  let completion_tokens = 0;
  try {
    /* 1. metadata & S3 --------------------------------------------- */
    const meta = dashboardId
      ? await getExcelMetadata(dashboardId)
      : await getExcelMetadata(null, assetId, table);

    const { s3_key, tables_name, queryPrompt, assetId: resolvedAssetId,   // NEW
      platform } = meta;

    /* ── normalise requested sheet name ──────────────────────────── */
    const rawSheet = (table || tables_name || '').trim();
    const sheetWanted = rawSheet.replace(/\.[^.]+$/, ''); // remove .csv/.xlsx/…

    /* download ----------------------------------------------------- */
    const obj = await s3Client.send(new GetObjectCommand({
      Bucket: process.env.S3_BUCKET,
      Key: s3_key
    }));
    const buf = await streamToBuffer(obj.Body);
    const wb = XLSX.read(buf, { type: 'buffer' });

    /* pick sheet – try requested, else first ----------------------- */
    let sheetName = wb.SheetNames[0];           // default
    if (sheetWanted) {
      const found = wb.SheetNames.find(
        s => s.toLowerCase() === sheetWanted.toLowerCase()
      );
      if (found) sheetName = found;
    }

    const data = XLSX.utils.sheet_to_json(wb.Sheets[sheetName]);
    if (!data.length)
      throw new Error(`Excel sheet "${sheetName}" is empty`);

    /* ---- existing logic below is unchanged ----------------------- */

    const toNum = v => {
      if (typeof v === 'number') return v;
      if (typeof v !== 'string') return v;
      const n = parseFloat(v.replace(/[%$,]/g, '').replace(/\s+/g, ''));
      return Number.isFinite(n) ? n : v;
    };
    data.forEach(r => Object.keys(r).forEach(c => (r[c] = toNum(r[c]))));

    const cols = Object.keys(data[0]);
    const tableName = sheetName.replace(/\W/g, '_') || 'excel_data';

    db = new sqlite3.Database(':memory:');
    await new Promise((res, rej) =>
      db.run(
        `CREATE TABLE ${tableName} (${cols.map(c => `"${c}" TEXT`).join(', ')})`,
        e => (e ? rej(e) : res())
      )
    );
    const ins = `INSERT INTO ${tableName} (${cols.map(c => `"${c}"`).join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`;
    const st = db.prepare(ins);
    data.forEach(r => st.run(cols.map(c => r[c] ?? '')));
    st.finalize();

    /* ★ NEW: build schemaMap for relax + prompt hints ---------------------- */
    const schemaMap = {
      [tableName]: {
        description: `(Excel sheet "${sheetName}")`,
        columns: cols.map(c => ({ column_name: c, data_type: 'TEXT' }))
      }
    };

    const codeTokens = extractLikelyCodeTokens(question || '');
    console.log('EXCEL AI CODE TOKENS    :', codeTokens);
    const allNameCols = getLikelyNameColumns(schemaMap).map(x => `${x.tbl}.${x.col}`);
    console.log('EXCEL AI NAME COLS      :', allNameCols);

    const codeHintLines = codeTokens.length
      ? codeTokens.map(ct => `User mentioned code ${ct}; treat code comparisons as case-insensitive.`).join('\n')
      : '';
    const nameColsHintLines = allNameCols.length
      ? `Candidate name columns: ${allNameCols.join(', ')}`
      : '';

    const textMatchGuidelines = `
• Treat user text filters as case-insensitive.
  – Use UPPER(col) = UPPER('value') for code-like IDs.
  – Use UPPER(col) LIKE UPPER('%value%') for names / partial text.
• OR across plausible name columns when ambiguous.
${nameColsHintLines ? '• ' + nameColsHintLines : ''}
${codeHintLines ? '• ' + codeHintLines : ''}
`.trim();

    /* ❃  determine SQL source ---------------------------------------- */
    let sqlQuery = null;
    let isUserGeneratedQuery = false;
    let relaxInfo = null;                                  // ★ NEW telemetry

    if (queryInput) {
      /* Case 1: User is editing/providing a query directly */
      sqlQuery = queryInput;
      isUserGeneratedQuery = true;
      console.log('Using provided query (editing mode)');
    } else if (question) {
      /* Case 2: User is asking a question (first time or new question) */
      console.log('Generating query from question (new question mode)');

      const schemaObj = Object.fromEntries(
        cols.map(c => [c, { column_name: c, data_type: 'TEXT' }])
      );

      const prompt = `
You have an in-memory SQLite table "${tableName}" (sheet "${sheetName}").
Generate a query that answers:
"${question}"

Schema:
${JSON.stringify(schemaObj, null, 2)}

${queryPrompt ? `Guidelines:\n${queryPrompt}` : ''}

Respond ONLY with: {"query":"SELECT ..."}.
`;

      /* ★ NEW: augment with text matching rules */
      const prompt_aug = `${prompt}

## Text Matching Rules
${textMatchGuidelines}
`;

      /* ★ NEW system message for allowlist + read-only */
      const systemMsg = {
        role: 'system',
        content: `
You generate SQLite-compatible SQL for an in-memory table "${tableName}".
SELECT-only. No writes. Use only columns provided.`.trim()
      };

      // const llm = await openai.chat.completions.create({ model:'gpt-4o-mini', messages:[{ role:'user', content: prompt }], ... });
      const llm = await openai.chat.completions.create({        // ★ NEW
        model: 'gpt-4o-mini',
        messages: [systemMsg, { role: 'user', content: prompt_aug }],
        tools: [{
          type: 'function',
          function: {
            name: 'return_sql_query',
            description: 'Returns SQL query.',
            parameters: { type: 'object', properties: { query: { type: 'string' } }, required: ['query'] }
          }
        }],
        tool_choice: { type: 'function', function: { name: 'return_sql_query' } },
        max_tokens: 800
      });

      prompt_tokens = llm.usage.prompt_tokens;
      completion_tokens = llm.usage.completion_tokens;

      sqlQuery = JSON.parse(
        llm.choices[0].message.tool_calls[0].function.arguments
      ).query.replace(/your_table_name/gi, tableName);
    }

    /* executor for relax pipeline */
    const execSqlite = (sql) => new Promise((res, rej) =>
      db.all(sql, (e, rows) => e ? rej(e) : res(rows))
    );

    const raw = await new Promise((res, rej) =>
      db.all(sqlQuery, (e, rows) => e ? rej(e) : res(rows))
    );

    /* ★ NEW: zero-row relax for Excel/SQLite -------------------------- */
    let rows = raw;
    if (!rows.length && !isUserGeneratedQuery) {
      try {
        relaxInfo = await relaxOnZeroRowsSqlite({
          sql: sqlQuery,
          schemaMap,
          executor: execSqlite,
          tableName
        });
        if (relaxInfo) {
          rows = relaxInfo.rows;
          sqlQuery = relaxInfo.sql;
          console.log(`RELAX (EXCEL) APPLIED : ${relaxInfo.stage} (${relaxInfo.reason})`);
        } else {
          console.log('RELAX (EXCEL) RESULT  : no recovery; keeping zero-row result.');
        }
      } catch (e) {
        console.warn('RELAX (EXCEL) ERROR   :', e.message);
      }
    }

    rows = rows.filter(r => Object.values(r).some(v => v != null)).slice(0, 1000);

    const domoResult = {
      // columns: Object.keys(rows[0] || {}).map(name => ({ name })),
      columns: applyColumnFormatting(                               // ← format
        Object.keys(rows[0] || {}).map(name => ({ name }))
      ),
      rows: rows.map(r => Object.values(r))
    };

    /* semantic tagging */
    if (domoResult.columns.length) {
      domoResult.columns = applyColumnFormatting(domoResult.columns);
    }

    return res.json({
      domoResult,
      query: sqlQuery,
      completion_tokens,
      prompt_tokens,
      assetId: resolvedAssetId,
      platform,
      isUserGeneratedQuery, // Indicate whether this was from user editing or AI generation
      ...(relaxInfo && { queryRelaxedFrom: relaxInfo.stage })   // ★ NEW telemetry
    });
  } catch (err) {
    console.error('askQuestionForExcel:', err);
    res.status(500).json({ error: err.message || 'Internal Server Error' });
  } finally {
    if (db) db.close();
  }
};


async function logTokens({
  adminId,
  dashboardId,
  assetId,
  platform,
  prompt,
  totalPromptTokens,
  totalResponseTokens
}) {
  return new Promise((resolve, reject) => {
    const connection =
      connectionProvider.mysqlConnectionStringProvider.getMysqlConnection();

    const sql = `
      INSERT INTO tokens_log
        (admin_id,
         dashboard_id,
         asset_id,
         platform,
         prompt,
         total_prompt_tokens,
         total_response_tokens)
      VALUES (?, ?, ?, ?, ?, ?, ?)`;

    const assetVal = Array.isArray(assetId) ? JSON.stringify(assetId) : assetId;

    const payload = [
      adminId,
      dashboardId,
      assetVal,
      platform,
      prompt,
      totalPromptTokens,
      totalResponseTokens
    ];

    console.log('logTokens payload →', payload.length, payload);

    connection.query(sql, payload, (err, rows) => {
      connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
        connection
      );

      if (err) return reject(err);
      if (rows?.affectedRows > 0) return resolve();
      reject(new Error(`tokens_log insert failed for prompt="${prompt}"`));
    });
  });
}



/*────────────────── helper – pulls first {...} JSON object ───────────────*/


function extractFirstJson(resp, keyName) {
  // 0️⃣  get the raw text that came back from the LLM
  const rawText =
    typeof resp?.generation === 'string'
      ? resp.generation
      : String(resp ?? '');

  /* 1️⃣  strip ``` fences (e.g. ```json … ``` or plain ```)  */
  const text = rawText.replace(/```[\s\S]*?```/g, m => {
    // keep inner content but drop the fences
    return m.replace(/^```[\w-]*\s*/, '').replace(/```$/, '');
  });

  /* 2️⃣  find every {...} block that mentions the key          */
  const braceRe = new RegExp(`\\{[\\s\\S]*?"${keyName}"[\\s\\S]*?\\}`, 'g');
  const candidates = text.match(braceRe) || [];

  /* 3️⃣  try to repair & parse each candidate                  */
  for (const raw of candidates) {
    try {
      const fixed = jsonrepair(raw);          // heals minor JSON sins
      const obj = JSON.parse(fixed);

      if (obj && Object.prototype.hasOwnProperty.call(obj, keyName)) {
        return obj;                           // ✅ first valid hit
      }
    } catch { /* keep looking */ }
  }

  return null;                                // nothing usable
}


exports.getInsights = async (req, res) => {
  console.log('▶ START  getInsights');
  const startTime = Date.now();

  /*────────── payload unpacking ──────────────────────────────────────────*/
  let {
    question,
    dashboardId = null,
    responseData,
    completion_tokens: queryCompletion = 0,
    prompt_tokens: queryPrompt = 0,
    assetId = null,
    platform = null
  } = req.body;
  const adminId = req.body.userDetails.adminId;

  /*────────── 0) validate responseData ───────────────────────────────────*/
  if (
    !responseData ||
    !Array.isArray(responseData.columns) ||
    !Array.isArray(responseData.rows)
  ) {
    return res.status(400).json({
      error:
        'Invalid responseData format. Expected { columns:[{name}], rows:[[...]] }'
    });
  }

  /*────────── asset metadata ─────────────────────────────────────────────*/
  if (dashboardId) {
    try {
      const meta = await getAssetMetadata(dashboardId);
      assetId = meta.assetId;
      platform = meta.platform;
    } catch (err) {
      console.error('getAssetMetadata error:', err);
      return res.status(400).json({ error: err.message });
    }
  } else if (!assetId || !platform) {
    return res.status(400).json({
      error: 'assetId and platform are required when dashboardId is absent.'
    });
  }

  /*────────── rows → objects, sampling for LLM ───────────────────────────*/
  // const { columns, rows } = responseData;
  // const data = rows.map(r =>
  //   columns.reduce((o, col, i) => ((o[col.name] = r[i]), o), {})
  // );

  // // const SAMPLE_ROWS = 100;

  // const MAX_SAMPLE_ROWS = 100;
  // let sampleRows = data.slice(0, MAX_SAMPLE_ROWS);

  // // rough token estimate (1 char ≈ 0.25 token)
  // const tokenBudget = 6000;                     // your safe limit
  // let approx = JSON.stringify(sampleRows).length / 4;

  // while (approx > tokenBudget && sampleRows.length > 10) {
  //   sampleRows = sampleRows.slice(0, Math.floor(sampleRows.length * 0.7));
  //   approx = JSON.stringify(sampleRows).length / 4;
  // }


  // const dataForLLM = data.slice(0, SAMPLE_ROWS).map(r => {
  //   const o = {};
  //   for (const [k, v] of Object.entries(r)) {
  //     if (typeof v === 'string' && v.length > 80) {
  //       o[k] = v.slice(0, 77) + '…';
  //     } else {
  //       o[k] = v;
  //     }
  //   }
  //   return o;
  // });

  // ── rows → objects ────────────────────────────────────────────────
  const { columns, rows } = responseData;

  const data = rows.map(r =>
    columns.reduce((o, col, i) => {
      o[col.name] = r[i];
      return o;
    }, {})
  );

  // ── smart sampling for the LLM prompt ─────────────────────────────
  // Try to keep as many rows as possible (up to 1 000) but never
  // exceed the token budget (≈ 6 000 tokens ~= 24 000 chars).
  const MAX_SAMPLE_ROWS = 1000;   // <<< hard cap you asked for
  const TOKEN_BUDGET = 16000;   // safe upper-bound for prompt tokens
  const TOKENS_PER_CHAR = 1 / 4;  // heuristics: 1 char ≈ 0.25 token
  const MIN_ROWS = 100;     // never go below this

  let sampleRows = data.slice(0, MAX_SAMPLE_ROWS);
  let approxTokens = JSON.stringify(sampleRows).length * TOKENS_PER_CHAR;

  // Iteratively trim to 70 % of current size until we fit.
  while (approxTokens > TOKEN_BUDGET && sampleRows.length > MIN_ROWS) {
    const newLen = Math.max(MIN_ROWS, Math.floor(sampleRows.length * 0.7));
    sampleRows = sampleRows.slice(0, newLen);
    approxTokens = JSON.stringify(sampleRows).length * TOKENS_PER_CHAR;
  }

  // ── final payload sent to the model (trim long strings) ──────────
  const dataForLLM = sampleRows.map(row => {
    const trimmed = {};
    for (const [k, v] of Object.entries(row)) {
      trimmed[k] =
        typeof v === 'string' && v.length > 80 ? v.slice(0, 77) + '…' : v;
    }
    return trimmed;
  });



  /*────────── fetch dashboard prompts (graph / summary) ──────────────────*/
  const connection =
    connectionProvider.mysqlConnectionStringProvider.getMysqlConnection();
  let dashboardData = {};
  try {
    if (dashboardId) {
      const [dashboardRows] = await connection
        .promise()
        .query(
          'SELECT graph_prompt, summary_prompt FROM dashboard_and_asset_info WHERE id = ?',
          [dashboardId]
        );
      dashboardData = dashboardRows[0] || {};
    }
  } finally {
    connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
      connection
    );
  }

  const {
    graph_prompt: graphPrompt = '',
    summary_prompt: summaryPrompt = ''
  } = dashboardData;

  /*────────── helper to call LLM & parse insights ───────────────────────*/
  const askForInsights = async (rowsSample) => {
    const llmPrompt = `You are a senior Business Analyst communicating with non-technical managers.

Dataset size : ${columns.length} columns × ${data.length} rows  
Sample (first ${rowsSample.length} rows):
${JSON.stringify(rowsSample, null, 2)}

Business question:
"${question}"

Write 3-5 clear, insight-rich observations that the data reveals.

Guidelines
- **Exactly one** insight (the first) must start with **"Based on provided data,"**; do **not** repeat the phrase in the remaining insights  
- One sentence per insight (concise but complete)  
- Include at least one specific number (%, $, units, etc.) in every insight  
- Be descriptive (trends, outliers, correlations) **and** may include advice or actions when obvious from the data  

${graphPrompt ? `Chart instructions: ${graphPrompt}\n` : ''}${summaryPrompt ? `Analysis instructions: ${summaryPrompt}\n` : ''}

Respond **ONLY** with valid JSON:
{ "insights": ["…", "…", "…"] }`;

    console.log('Calling Llama-4-Scout for INSIGHTS');
    const resp = await callLlama4Scout(llmPrompt, { max_tokens: 256 });

    /* log full assistant text for debugging */
    console.log('\n—— Raw assistant text (insights) ——\n', resp.generation || resp);

    const parsed = extractFirstJson(resp, 'insights');
    const list = parsed?.insights || [];

    return { list, resp };
  };

  /*────────── first attempt — 40-row sample ─────────────────────────────*/
  let { list: insights, resp: insightsResp } = await askForInsights(dataForLLM);

  /*────────── fallback — 10-row sample if JSON missing ──────────────────*/
  if (!insights.length) {
    console.warn('No JSON insights returned – retrying with smaller sample (10 rows)');
    const miniSample = data.slice(0, 10);
    ({ list: insights, resp: insightsResp } = await askForInsights(miniSample));
  }

  /*────────── token roll-up & logging ───────────────────────────────────*/
  const insights_prompt_tokens = Number(insightsResp?.prompt_token_count || 0);
  const insights_completion_tokens = Number(insightsResp?.generation_token_count || 0);

  const totalPromptTokens = queryPrompt + insights_prompt_tokens;
  const totalResponseTokens = queryCompletion + insights_completion_tokens;

  try {
    await logTokens({
      adminId,
      dashboardId,
      assetId,
      platform,
      prompt: question,
      totalPromptTokens,
      totalResponseTokens
    });
  } catch (err) {
    console.error('Error logging tokens:', err);
  }

  /*────────── respond ───────────────────────────────────────────────────*/
  return res.json({
    insights,
    elapsedMs: Date.now() - startTime,
    tokens: { prompt: totalPromptTokens, completion: totalResponseTokens }
  });
};



exports.getUsersAssignedToDatasets = async function (req, res) {
  const assetId = req.body.assetId;
  const platform = req.body.platform;
  const orgId = req.body.userDetails.organisationId;

  const connection =
    connectionProvider.mysqlConnectionStringProvider.getMysqlConnection();

  const queryStatement = `select a.first_name, a.last_name, a.work_email, a.id, af.id as filter_id, af.asset_id as asset_id from admin_info a 
    left join asset_filter_info af 
    on a.id = af.user_id and af.asset_id = ? and af.platform = ? where a.organisation_id=? and a.role=?`;

  const payload = [assetId, platform, orgId, 2];

  connection.query(queryStatement, payload, function (err, rows, fields) {
    if (err) {
      res.status(500).send("Internal Server Error");
      connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
        connection
      );
    } else {
      const userWithSameAssetId = rows.filter(
        (r) => r.asset_id == assetId
      );
      const userWithNullAssetId = rows.filter(
        (r) => r.asset_id == null
      );
      const userWithDifferentAssetId = rows.filter(
        (r) => r.asset_id != assetId
      );

      const finalArray = [
        ...userWithSameAssetId,
        ...userWithNullAssetId,
      ];

      userWithDifferentAssetId.forEach((user) => {
        if (!finalArray.find((f) => f.id == user.id)) {
          finalArray.push({ ...user, filter_id: null, asset_id: null });
        }
      });

      const queryStatement1 = `select gi.*, agf.asset_id from groups_info gi 
        left join asset_group_filter_info agf 
        on gi.id = agf.groups_info_id and agf.asset_id = ? and agf.platform = ? where gi.org_id=?`;

      const payload1 = [assetId, platform, orgId];

      connection.query(
        queryStatement1,
        payload1,
        function (err, rows1, fields) {
          if (err) {
            // console.log("ERROR", err);
            res.status(500).send("Internal Server Error");
            connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
              connection
            );
          } else {
            const groupsWithSameAssetId = rows1.filter(
              (r) => r.asset_id == assetId
            );
            const groupsWithNullAssetId = rows1.filter(
              (r) => r.asset_id == null
            );
            const groupsWithDifferentAssetId = rows1.filter(
              (r) => r.asset_id != assetId
            );

            const finalGroupsArray = [
              ...groupsWithSameAssetId,
              ...groupsWithNullAssetId,
            ];

            groupsWithDifferentAssetId.forEach((group) => {
              if (!finalGroupsArray.find((f) => f.id == group.id)) {
                finalGroupsArray.push({ ...group, asset_id: null });
              }
            });

            res.json({ userDetails: finalArray, groups: finalGroupsArray });
            connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
              connection
            );
          }
        }
      );
    }
  });
};



exports.shareAsset = async function (req, res) {
  const connection =
    connectionProvider.mysqlConnectionStringProvider.getMysqlConnection();

  const { adminId, organisationId } = req.body.userDetails;
  const { assetId, platform, users = [] } = req.body;

  /* ─── basic validation ─── */
  if (!assetId || !platform || !users.length) {
    res.status(400).send("assetId, platform and at least one user are required");
    connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(connection);
    return;
  }

  /* ────────────────────────────────────────────────────────────────
     1. DUPLICATE-CHECK: has this admin already shared this asset
        with any of the requested users?
     ──────────────────────────────────────────────────────────────── */
  const userIds = users.map(u => u.id);
  const placeholders = userIds.map(() => '?').join(',');   // "(?,?,?)"
  const dupCheckSQL = `
    SELECT user_id
    FROM asset_filter_info
    WHERE asset_id = ?
      AND sharred_by = ?
      AND user_id IN (${placeholders})`;

  connection.query(
    dupCheckSQL,
    [assetId, adminId, ...userIds],
    (err, dupRows) => {
      if (err) {
        res.status(500).send("Internal Server Error");
        connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(connection);
        return;
      }

      if (dupRows.length) {
        res.status(409).send("Already exist");
        connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(connection);
        return;                       // 🚫 stop right here
      }

      /* ────────────────────────────────────────────────
         2. No duplicates → proceed with the inserts
         ──────────────────────────────────────────────── */
      const insertSQL = `
        INSERT INTO asset_filter_info
          (user_id, org_id, asset_id, platform, sharred_by)
        VALUES
          (?,?,?,?,?)`;

      const totalRecords = users.length;
      let success = 0, error = 0;

      users.forEach(({ id: userId }) => {
        const payload = [
          userId,           // admin_id  (recipient)
          organisationId,   // org_id
          assetId,          // asset_id
          platform,         // platform
          adminId           // created_by (executing admin)
        ];

        connection.query(insertSQL, payload, (err) => {
          if (err) error++; else success++;

          if (success + error === totalRecords) {
            res.status(200).send({ totalRecords, success, error });
            connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(connection);
          }
        });
      });
    }
  );
};



exports.shareAssetToGroups = async function (req, res) {
  const connection =
    connectionProvider.mysqlConnectionStringProvider.getMysqlConnection();

  const { adminId, organisationId } = req.body.userDetails;
  let { assetId, platform, groups, groupId } = req.body;

  if (!groups || !Array.isArray(groups)) {
    groups = groupId ? [{ id: groupId }] : [];
  }

  /* ─── basic validation ─── */
  if (!assetId || !platform || !groups.length) {
    res.status(400).send("assetId, platform and at least one group are required");
    connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(connection);
    return;
  }

  /* ────────────────────────────────────────────────────────────────
     1. DUPLICATE-CHECK: has this admin already shared this asset
        with any of the requested groups?
     ──────────────────────────────────────────────────────────────── */
  const groupIds = groups.map(g => g.id);
  const placeholders = groupIds.map(() => '?').join(',');
  const dupCheckSQL = `
    SELECT groups_info_id
    FROM asset_group_filter_info
    WHERE asset_id = ?
      AND sharred_by = ?
      AND groups_info_id IN (${placeholders})`;

  connection.query(
    dupCheckSQL,
    [assetId, adminId, ...groupIds],
    (err, dupRows) => {
      if (err) {
        res.status(500).send("Internal Server Error");
        connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(connection);
        return;
      }

      if (dupRows.length) {
        res.status(409).send("Already exist");
        connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(connection);
        return;                       // 🚫 stop right here
      }

      /* ────────────────────────────────────────────────
         2. No duplicates → proceed with the inserts
         ──────────────────────────────────────────────── */
      const insertSQL = `
        INSERT INTO asset_group_filter_info
          (groups_info_id, org_id, asset_id, platform, sharred_by)
        VALUES
          (?,?,?,?,?)`;

      const totalRecords = groups.length;
      let success = 0, error = 0;

      groups.forEach(({ id: grpId }) => {
        const payload = [
          grpId,            // groups_info_id
          organisationId,   // org_id
          assetId,          // asset_id
          platform,         // platform
          adminId           // created_by
        ];

        connection.query(insertSQL, payload, (err) => {
          if (err) error++; else success++;

          if (success + error === totalRecords) {
            res.status(200).send({ totalRecords, success, error });
            connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(connection);
          }
        });
      });
    }
  );
};



exports.unshareAsset = async function (req, res) {
  const connection =
    connectionProvider.mysqlConnectionStringProvider.getMysqlConnection();

  const { assetId, userId } = req.params;

  const deleteSQL =
    "DELETE FROM asset_filter_info WHERE asset_id = ? AND user_id = ?";

  connection.query(deleteSQL, [assetId, userId], (err) => {
    if (err) {
      res.status(500).send("Internal Server Error");
      connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(connection);
      return;
    }

    res.status(200).json({ message: "Un-shared" });
    connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(connection);
  });
};


exports.unshareAssetFromGroup = async function (req, res) {
  const connection =
    connectionProvider.mysqlConnectionStringProvider.getMysqlConnection();

  const { assetId, groupId } = req.params;

  const deleteSQL =
    "DELETE FROM asset_group_filter_info WHERE asset_id = ? AND groups_info_id = ?";

  connection.query(deleteSQL, [assetId, groupId], (err) => {
    if (err) {
      res.status(500).send("Internal Server Error");
      connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(connection);
      return;
    }

    res.status(200).json({ message: "Un-shared" });
    connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(connection);
  });
};


exports.getAssetsById = async function (req, res) {
  const connection = connectionProvider.mysqlConnectionStringProvider.getMysqlConnection();

  if (req.body.userDetails.role == 2) {
    // Step 1: Get user's directly assigned assets
    const directAssetsQuery = `
      SELECT 
        afi.*, 
        a.first_name, 
        a.last_name,
        -- Snowflake assets with config
        sf.asset_uuid as sf_uuid,
        sf.warehouse_name,
        sf.database_name as sf_database,
        sf.schema_name,
        sf.table_name as sf_table,
        sf.created_at as sf_created_at,
        sc.username as sf_username,
        sc.account_id,
        -- MySQL assets with config
        my.asset_uuid as my_uuid,
        my.database_name as my_database,
        my.table_name as my_table,
        my.created_at as my_created_at,
        mc.username as my_username,
        mc.host,
        -- Excel assets
        ex.asset_uuid as ex_uuid,
        ex.s3_key,
        ex.table_name as ex_table,
        ex.created_at as ex_created_at
      FROM asset_filter_info afi
      INNER JOIN admin_info a ON afi.sharred_by = a.id
      LEFT JOIN snowflake_table_asset sf ON (afi.asset_id = sf.id AND afi.platform = 'Snowflake')
      LEFT JOIN snowflake_config sc ON sf.snowflake_config_id = sc.id
      LEFT JOIN mysql_table_asset my ON (afi.asset_id = my.id AND afi.platform = 'MySQL')
      LEFT JOIN mysql_config mc ON my.mysql_config_id = mc.id
      LEFT JOIN excel_table_asset ex ON (afi.asset_id = ex.id AND afi.platform = 'Excel')
      WHERE afi.user_id = ?`;

    const payload = [req.body.userDetails.adminId];

    connection.query(directAssetsQuery, payload, function (err, directAssets, fields) {
      if (err) {
        console.log("ERROR", err);
        res.status(500).send("Internal Server Error");
        connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(connection);
        return;
      }

      // Step 2: Get user's groups (same logic as dashboard function)
      const groupsQuery = `
        SELECT * FROM groups_info WHERE org_id = ? AND category = 1
        UNION
        SELECT gi.* FROM groups_info gi
        INNER JOIN group_user gu ON gi.id = gu.group_id 
        WHERE gi.org_id = ? AND gu.user_id = ?`;

      const groupsPayload = [
        req.body.userDetails.organisationId,
        req.body.userDetails.organisationId,
        req.body.userDetails.adminId,
      ];

      connection.query(groupsQuery, groupsPayload, function (err, groups, fields) {
        if (err) {
          console.log("ERROR", err);
          res.status(500).send("Internal Server Error");
          connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(connection);
          return;
        }

        // Step 3: Process dynamic groups (same logic as dashboard function)
        const dynamicGroups = groups.filter((g) => g.category == 1);
        const filteredGroups = groups.filter((g) => g.category == 0);

        dynamicGroups.forEach((r) => {
          const dynamicObject = JSON.parse(r.dynamic_parameter);
          const filterProperties = Object.keys(dynamicObject);
          filterProperties.every((f) => {
            const values = dynamicObject[f];
            let valueToSearch = null;
            if (f == "Job Title") {
              valueToSearch = req.body.userDetails.jobTitle;
            } else if (f == "Location") {
              valueToSearch = req.body.userDetails.location;
            } else if (f == "Department") {
              valueToSearch = req.body.userDetails.department;
            }
            if (values.find((v) => v == valueToSearch)) {
              filteredGroups.push(r);
              return true;
            }
          });
        });

        const groupIds = filteredGroups.map((f) => f.id);

        // Step 4: Get group-based assets
        const groupAssetsQuery = `
          SELECT 
            agfi.*,
            agfi.asset_id,
            agfi.platform,
            a.first_name,
            a.last_name,
            -- Snowflake assets with config
            sf.asset_uuid as sf_uuid,
            sf.warehouse_name,
            sf.database_name as sf_database,
            sf.schema_name,
            sf.table_name as sf_table,
            sf.created_at as sf_created_at,
            sc.username as sf_username,
            sc.account_id,
            -- MySQL assets with config
            my.asset_uuid as my_uuid,
            my.database_name as my_database,
            my.table_name as my_table,
            my.created_at as my_created_at,
            mc.username as my_username,
            mc.host,
            -- Excel assets
            ex.asset_uuid as ex_uuid,
            ex.s3_key,
            ex.table_name as ex_table,
            ex.created_at as ex_created_at
          FROM asset_group_filter_info agfi
          LEFT JOIN admin_info a ON agfi.sharred_by = a.id
          LEFT JOIN snowflake_table_asset sf ON (agfi.asset_id = sf.id AND agfi.platform = 'Snowflake')
          LEFT JOIN snowflake_config sc ON sf.snowflake_config_id = sc.id
          LEFT JOIN mysql_table_asset my ON (agfi.asset_id = my.id AND agfi.platform = 'MySQL')
          LEFT JOIN mysql_config mc ON my.mysql_config_id = mc.id
          LEFT JOIN excel_table_asset ex ON (agfi.asset_id = ex.id AND agfi.platform = 'Excel')
          WHERE agfi.groups_info_id IN (?)`;

        const groupIdPayload = [groupIds.length ? groupIds : null];

        connection.query(groupAssetsQuery, groupIdPayload, function (err, groupAssets, fields) {
          if (err) {
            console.log("ERROR", err);
            res.status(500).send("Internal Server Error");
            connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(connection);
            return;
          }

          // Step 5: Consolidate and deduplicate assets
          const allAssets = [...directAssets];

          // Add group assets that aren't already in direct assets
          groupAssets.forEach((groupAsset) => {
            const isDuplicate = directAssets.find(
              (directAsset) =>
                directAsset.asset_id === groupAsset.asset_id &&
                directAsset.platform === groupAsset.platform
            );
            if (!isDuplicate) {
              allAssets.push(groupAsset);
            }
          });

          // Step 6: Transform data for frontend consumption
          // const snowflakeAssets = [];
          // const mysqlAssets = [];
          // const excelAssets = [];

          // allAssets.forEach((asset) => {
          //   if (asset.platform === 'Snowflake' && asset.sf_uuid) {
          //     snowflakeAssets.push({
          //       id: asset.sf_uuid,
          //       asset_uuid: asset.sf_uuid,
          //       username: asset.sf_username,
          //       account_id: asset.account_id,
          //       table_name: asset.sf_table,
          //       warehouse_name: asset.warehouse_name,
          //       database_name: asset.sf_database,
          //       schema_name: asset.schema_name,
          //       created_at: asset.sf_created_at,
          //       shared_by_name: `${asset.first_name} ${asset.last_name}`
          //     });
          //   } else if (asset.platform === 'MySQL' && asset.my_uuid) {
          //     mysqlAssets.push({
          //       id: asset.my_uuid,
          //       asset_uuid: asset.my_uuid,
          //       username: asset.my_username,
          //       host: asset.host,
          //       table_name: asset.my_table,
          //       database_name: asset.my_database,
          //       created_at: asset.my_created_at,
          //       shared_by_name: `${asset.first_name} ${asset.last_name}`
          //     });
          //   } else if (asset.platform === 'Excel' && asset.ex_uuid) {
          //     excelAssets.push({
          //       id: asset.ex_uuid,
          //       asset_uuid: asset.ex_uuid,
          //       s3_key: asset.s3_key,
          //       table_name: asset.ex_table,
          //       created_at: asset.ex_created_at,
          //       shared_by_name: `${asset.first_name} ${asset.last_name}`
          //     });
          //   }
          // });

          // Step 6: Transform data for frontend consumption
          const snowflakeAssets = [];
          const mysqlAssets = [];
          const excelAssets = [];

          allAssets.forEach(asset => {
            if (asset.platform === 'Snowflake' && asset.sf_uuid) {
              snowflakeAssets.push({
                id: asset.sf_uuid,            // unique key for React
                dbId: asset.asset_id,           // numeric PK from DB
                asset_uuid: asset.sf_uuid,
                username: asset.sf_username,
                account_id: asset.account_id,
                table_name: asset.sf_table,
                warehouse_name: asset.warehouse_name,
                database_name: asset.sf_database,
                schema_name: asset.schema_name,
                created_at: asset.sf_created_at,
                shared_by_name: `${asset.first_name} ${asset.last_name}`
              });
            } else if (asset.platform === 'MySQL' && asset.my_uuid) {
              mysqlAssets.push({
                id: asset.my_uuid,
                dbId: asset.asset_id,
                asset_uuid: asset.my_uuid,
                username: asset.my_username,
                host: asset.host,
                table_name: asset.my_table,
                database_name: asset.my_database,
                created_at: asset.my_created_at,
                shared_by_name: `${asset.first_name} ${asset.last_name}`
              });
            } else if (asset.platform === 'Excel' && asset.ex_uuid) {
              excelAssets.push({
                id: asset.ex_uuid,
                dbId: asset.asset_id,
                asset_uuid: asset.ex_uuid,
                s3_key: asset.s3_key,
                table_name: asset.ex_table,
                created_at: asset.ex_created_at,
                shared_by_name: `${asset.first_name} ${asset.last_name}`
              });
            }
          });
          // Console logs to inspect the populated arrays
          console.log('Snowflake Assets:', snowflakeAssets);
          console.log('MySQL Assets:', mysqlAssets);
          console.log('Excel Assets:', excelAssets);
          // Step 7: Send response
          res.json({
            snowflakeAssets,
            mysqlAssets,
            excelAssets
          });

          connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(connection);
        });
      });
    });
  } else {
    res.status(403).json({ error: "Access denied. This function is only available for role 2." });
    connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(connection);
  }
};




// exports.getCharts = async (req, res) => {

//   console.log('▶ START  getCharts');
//   const startTime = Date.now();

//   /*───────────────────────────── LOGGER ─────────────────────────────*/
//   /*───────────────────────────── LOGGER ─────────────────────────────*/
//   const step = (() => {
//     let counter = 0;                                       // private state
//     return (label, payload = null) => {
//       const tag = `#${String(++counter).padStart(2, '0')} ${label}`;
//       console.log(tag);
//       if (payload !== null) {
//         console.dir(payload, { depth: 5, maxArrayLength: 20 });
//       }
//     };
//   })();
//   /*──────────────────────────────────────────────────────────────────*/

//   /*──────────────────────────────────────────────────────────────────*/


//   /*────────── payload unpacking ──────────────────────────────────────────*/
//   let {
//     question,
//     dashboardId = null,
//     responseData,
//     completion_tokens: queryCompletion = 0,
//     prompt_tokens: queryPrompt = 0,
//     assetId = null,
//     platform = null
//   } = req.body;
//   const adminId = req.body.userDetails.adminId;

//   /*────────── 0) validate responseData ───────────────────────────────────*/
//   if (
//     !responseData ||
//     !Array.isArray(responseData.columns) ||
//     !Array.isArray(responseData.rows)
//   ) {
//     return res.status(400).json({
//       error:
//         'Invalid responseData format. Expected { columns:[{name}], rows:[[...]] }'
//     });
//   }

//   /*────────── asset metadata ─────────────────────────────────────────────*/
//   if (dashboardId) {
//     try {
//       const meta = await getAssetMetadata(dashboardId);
//       assetId = meta.assetId;
//       platform = meta.platform;
//     } catch (err) {
//       console.error('getAssetMetadata error:', err);
//       return res.status(400).json({ error: err.message });
//     }
//   } else if (!assetId || !platform) {
//     return res.status(400).json({
//       error: 'assetId and platform are required when dashboardId is absent.'
//     });
//   }

//   /*────────── rows → objects ─────────────────────────────────────────────*/
//   const { columns, rows } = responseData;

//   const columnFormats = columns.reduce((m, c) => {
//     if (c.format) m[c.name] = c.format;
//     return m;
//   }, {});
//   // const getFmt = col => columnFormats[col];
//   const getFmt = col => columnFormats[col] || '';

//   // const data = rows.map(r =>
//   //   columns.reduce((o, col, i) => ((o[col.name] = r[i]), o), {})
//   // );

//   const data = rows.map(r =>
//     columns.reduce((o, col, i) => {          // use index, never Object.values()
//       o[col.name] = r[i];
//       return o;
//     }, {})
//   );

//   // const isBlank = v =>
//   //   v === null ||
//   //   v === undefined ||
//   //   v === '' ||
//   //   (typeof v === 'number' && v === 0) ||
//   //   (typeof v === 'string' && v.trim() === '0');

//   const isBlank = v =>
//     v === null ||
//     v === undefined ||
//     (typeof v === 'string' && v.trim() === '');


//   // Keep only columns where at least one row is non-blank
//   const activeCols = columns
//     .map(c => c.name)
//     .filter(colName => data.some(r => !isBlank(r[colName])));

//   // If every column is blank, there’s nothing to chart
//   if (!activeCols.length) {
//     return res.status(400).json({
//       error: 'All columns are empty / 0; nothing to chart.'
//     });
//   }

//   /*────────── fetch chart catalog + dashboard prompts ────────────────────*/
//   const connection =
//     connectionProvider.mysqlConnectionStringProvider.getMysqlConnection();
//   let chartTypes = [];
//   let dashboardData = {};
//   try {
//     const [rows] = await connection
//       .promise()
//       .query(
//         'SELECT chart_name, chart_category, chart_structure FROM chart_types'
//       );
//     chartTypes = rows;

//     if (dashboardId) {
//       const [dashboardRows] = await connection
//         .promise()
//         .query(
//           'SELECT graph_prompt, summary_prompt FROM dashboard_and_asset_info WHERE id = ?',
//           [dashboardId]
//         );
//       dashboardData = dashboardRows[0] || {};
//     }
//   } finally {
//     connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
//       connection
//     );
//   }

//   const {
//     graph_prompt: graphPrompt = '',
//     summary_prompt: summaryPrompt = ''
//   } = dashboardData;

//   /*────────── column profiling ───────────────────────────────────────────*/

//   const cols = activeCols;

//   const uniqSize = c => new Set(data.map(r => r[c]).filter(v => v != null)).size;


//   const LOW_CARD = Math.max(2, Math.ceil(data.length * 0.2));
//   /* ----------  helpers ---------- */
//   const isNumeric = v =>
//     v !== null &&
//     v !== '' &&
//     !Array.isArray(v) &&
//     (
//       (typeof v === 'number' && Number.isFinite(v)) ||
//       // (typeof v === 'string' && /^[+-]?\d+(\.\d+)?$/.test(v.trim()))
//       (typeof v === 'string' &&
//         /^[+-]?\d{1,3}(,\d{3})*(\.\d+)?$|^[+-]?\d+(\.\d+)?$/
//           .test(v.replace(/[$,]/g, '').trim()))

//     );

//   /* ----------  numeric column list ---------- */
//   const numericCols = cols.filter(c =>
//     data.every(r => {
//       const v = r[c];
//       return v === null || v === '' || isNumeric(v);
//     })
//   );

//   /* ----------  robust ID detector ---------- */
//   const idNameRe = /\b(id|identifier)\b|(?:^|_)(id|key|no|num|number)s?$/i;
//   // const metricHintRe = /total|amount|revenue|sales|margin|cost|price/i;
//   const metricHintRe = /total|amount|revenue|sales|margin|cost|price|target/i;
//   const isIdLike = c => {
//     /* ➊ Explicit keyword in the column name */

//     if (metricHintRe.test(c)) return false;   // treat as measure

//     /* ➋ High-uniqueness heuristic — BUT **only** if the column is numeric */
//     if (!numericCols.includes(c)) return false;


//     const uniqRatio = uniqSize(c) / data.length;


//     const allInts = data.every(r =>
//       r[c] == null || Number.isInteger(+r[c]));   // tolerate numeric strings
//     return allInts && uniqRatio >= 0.9;

//   };

//   const idCols = new Set(cols.filter(isIdLike));

//   /* ----------  time / date helpers ---------- */
//   const isYearColName = c => /(^|_)year(s)?$/i.test(c) || /\byear\b/i.test(c);
//   const isMonthColName = c => /(^|_)month(s)?$/i.test(c) || /\bmonth\b/i.test(c);
//   const isQuarterColName = c => /(^|_)qtr|quarter(s)?$/i.test(c);
//   const isWeekColName = c => /(^|_)week(s)?$/i.test(c) || /\bweek\b/i.test(c);
//   const isDayColName = c => /(^|_)day(s)?$/i.test(c) || /\bday\b/i.test(c);

//   const YEAR_MAX_CARDINALITY = 120;
//   const isYear = c =>
//     numericCols.includes(c) &&
//     uniqSize(c) <= YEAR_MAX_CARDINALITY &&
//     (isYearColName(c) ||
//       data.every(r =>
//         Number.isInteger(r[c]) &&
//         r[c] >= 1900 &&
//         r[c] <= new Date().getFullYear() + 1
//       )
//     );

//   const isMonth = c =>
//     numericCols.includes(c) &&
//     uniqSize(c) <= 12 &&
//     (isMonthColName(c) ||
//       data.every(r => Number.isInteger(r[c]) && r[c] >= 1 && r[c] <= 12));

//   const isQuarter = c =>
//     numericCols.includes(c) &&
//     uniqSize(c) <= 4 &&
//     (isQuarterColName(c) ||
//       data.every(r => Number.isInteger(r[c]) && r[c] >= 1 && r[c] <= 4));

//   const isWeek = c =>
//     numericCols.includes(c) &&
//     isWeekColName(c) &&
//     uniqSize(c) <= 53 &&
//     data.every(r => Number.isInteger(r[c]) && r[c] >= 1 && r[c] <= 53);

//   const isDay = c =>
//     numericCols.includes(c) &&
//     isDayColName(c) &&
//     uniqSize(c) <= 31 &&
//     data.every(r => Number.isInteger(r[c]) && r[c] >= 1 && r[c] <= 31);

//   const isTemporal = c =>
//     isYear(c) || isQuarter(c) || isMonth(c) || isWeek(c) || isDay(c) ||
//     dateCols.includes(c);


//   const isTimeNumeric = c => isYear(c) || isMonth(c) || isQuarter(c) || isWeek(c) || isDay(c);

//   /* ----------  string & date columns ---------- */
//   const dateCols = cols
//     .filter(c =>
//       data.some(
//         r =>
//           r[c] instanceof Date ||
//           (typeof r[c] === 'string' && !isNaN(Date.parse(r[c])))
//       )
//     )
//     .concat(numericCols.filter(isTimeNumeric));

//   const stringCols = cols.filter(c =>
//     data.some(r => typeof r[c] === 'string' && r[c] !== null)
//   );

//   /* ----------  measure & dimension selection ---------- */
//   const measureRe = /total|sum|amount|quantity|qty|sales|revenue|profit|cost|price|target|count$/i;

//   // /* numeric measures, but NOT IDs or time-numeric */
//   // let measureCols = numericCols.filter(
//   //   c => !idCols.has(c) &&
//   //     !isTimeNumeric(c) &&
//   //     !/_?year(_|$)/i.test(c) &&
//   //     uniqSize(c) > LOW_CARD
//   // );
//   /* numeric measures, but NOT IDs or time-numeric */
//   let measureCols = numericCols.filter(
//     c => !idCols.has(c) &&
//       !isTimeNumeric(c) &&
//       !/_?year(_|$)/i.test(c)
//   );
//   if (!measureCols.length)
//     measureCols = numericCols.filter(c => !idCols.has(c) && !isTimeNumeric(c));
//   if (!measureCols.length)
//     measureCols = numericCols.filter(c => !idCols.has(c));

//   /* prefer profit / margin style first */
//   const profitRe = /margin|profit|net/i;
//   measureCols.sort((a, b) => profitRe.test(b) - profitRe.test(a));
//   const bestValueColumn = measureCols[0] || cols[0];

//   /* dimensions: strings or dates, excluding ID columns */
//   /* ----------  dimension selection  ---------- */
//   const dimRe = /name|category|city|state|region|country|segment|date|year|month|quarter|day|rep/i;


//   // 1️⃣  start with pure string columns (NO date cols, NO IDs)
//   let dimensionCols = stringCols
//     .filter(c => !idCols.has(c) && !dateCols.includes(c) && dimRe.test(c));

//   /* 🟢  NEW: remove duplicates */
//   dimensionCols = [...new Set(dimensionCols)];

//   // 2️⃣  require at least 2 distinct values
//   dimensionCols = dimensionCols.filter(c => uniqSize(c) > 1);



//   // 3️⃣  if still empty, try *any* other string dimension (still >1 distinct)
//   if (!dimensionCols.length)
//     dimensionCols = stringCols.filter(
//       c => !idCols.has(c) && !dateCols.includes(c) && uniqSize(c) > 1);

//   // 4️⃣  **NEW priority** – fall back to DATE / TIME columns  
//   //     (e.g. MONTH, YEAR) before we ever consider numeric quasi-dims.
//   if (!dimensionCols.length && dateCols.length)
//     dimensionCols = dateCols.filter(c => uniqSize(c) > 1);

//   // 5️⃣  last-chance: numeric quasi-dims that aren’t IDs / time and vary
//   if (!dimensionCols.length && numericCols.length)
//     dimensionCols = numericCols.filter(
//       c => !idCols.has(c) && !isTimeNumeric(c) && uniqSize(c) > 1);

//   /*───────────────────────────────────────────────────────────────*
// *  >>>  Ensure classic Month × Year payloads have TWO dims  <<< *
// *───────────────────────────────────────────────────────────────*/
//   const yearDim = cols.find(c => isYear(c));
//   if (yearDim && !dimensionCols.includes(yearDim) && uniqSize(yearDim) > 1) {
//     dimensionCols.push(yearDim);          // now ['MONTH_NAME', 'YEAR']
//   }


//   /* complexity + magnitude profile */
//   let MANY_CATS = 15;
//   let MANY_METRIC = 3;

//   const prefDims = dimensionCols.filter(c => uniqSize(c) <= MANY_CATS);

//   // helper → dimension with *smallest* cardinality
//   const smallestDim = dimensionCols.reduce((best, c) =>
//     best == null || uniqSize(c) < uniqSize(best) ? c : best, null);

//   /*───────────────────────────────────────────────────────────────────────────*
//   *    UNIVERSAL HELPERS  (place immediately above the “for … of” loop)      *
//   *───────────────────────────────────────────────────────────────────────────*/
//   const MAX_BARS = 40;                     // global trim limit

//   // 1️⃣ Pick the dimension with the fewest unique values (> 1)
//   //    if *all* dimensions exceed MANY_CATS.
//   const pickBestCategory = () => {
//     const candidate = dimensionCols
//       .filter(c => uniqSize(c) > 1)
//       .sort((a, b) => uniqSize(a) - uniqSize(b))[0];
//     return candidate || cols.find(c => !idCols.has(c)) || cols[0];
//   };

//   // Replace the old heuristic
//   // const bestCategoryColumn = prefDims[0] || pickBestCategory();

//   // Replace the old heuristic
//   // let bestCategoryColumn = prefDims[0] || pickBestCategory();

//   //   Guard against accidentally picking a metric column
//   let bestCategoryColumn = prefDims.find(c => !measureCols.includes(c))
//     || pickBestCategory();

//   // Look across *all* columns, not just the current dim list
//   const oneToOneTime = cols.find(
//     c => isTemporal(c) && uniqSize(c) === data.length   // one unique value per row
//   );
//   if (oneToOneTime) bestCategoryColumn = oneToOneTime;

//   /* make sure the promoted column is present at the front of dimensionCols */
//   if (oneToOneTime && !dimensionCols.includes(oneToOneTime)) {
//     dimensionCols.unshift(oneToOneTime);
//   }



//   step('PROFILE',
//     { activeCols, measureCols, dimensionCols, bestValueColumn, bestCategoryColumn });


//   // 2️⃣ Trim long tails and roll them into an “Other” bucket
//   const trimAgg = (agg, limit = MAX_BARS) => {
//     if (agg.categories.length <= limit) return agg;
//     const zipped = agg.categories.map((c, i) => ({ cat: c, val: agg.values[i] }))
//       .sort((a, b) => b.val - a.val);
//     const top = zipped.slice(0, limit);
//     const otherVal = zipped.slice(limit).reduce((s, o) => s + o.val, 0);
//     return {
//       categories: top.map(o => o.cat).concat('Other'),
//       values: top.map(o => o.val).concat(otherVal)
//     };
//   };

//   // 3️⃣  For grouped / multi-axis charts → get only the TOP-N categories first
//   const topCategories = (catCol, limit = MAX_BARS) => {
//     // const totals = {};
//     const totals = new Map();
//     data.forEach(r => {
//       const k = r[catCol];
//       totals.set(k, (totals.get(k) || 0) + safeNumber(r[bestValueColumn]));
//     });
//     return [...totals.entries()]
//       .sort((a, b) => b[1] - a[1])
//       .slice(0, limit)
//       .map(([k]) => k);
//   };

//   // return top N categories for a chosen dim *using a chosen metric*
//   // const topNCategoriesByMetric = (catCol, metricCol, limit = MAX_BARS) => {
//   //   const totals = {};
//   //   data.forEach(r => {
//   //     const k = r[catCol];
//   //     totals[k] = (totals[k] || 0) + safeNumber(r[metricCol]);
//   //   });
//   //   return Object.entries(totals)
//   //     .sort((a, b) => b[1] - a[1])
//   //     .slice(0, limit)
//   //     .map(([k]) => k);
//   // };

//   const topNCategoriesByMetric = (catCol, metricCol, limit = MAX_BARS) => {
//     const totals = new Map();                 // ← keep original type
//     data.forEach(r => {
//       const k = r[catCol];
//       totals.set(k, (totals.get(k) || 0) + safeNumber(r[metricCol]));
//     });
//     return [...totals.entries()]
//       .sort((a, b) => b[1] - a[1])
//       .slice(0, limit)
//       .map(([k]) => k);                      // k keeps its original type
//   };

//   /*───────────────────────────────────────────────────────────────────────────*/



//   const secondaryDimensions = dimensionCols.filter(c => c !== bestCategoryColumn);
//   const secondaryMeasures = numericCols.filter(
//     c => c !== bestValueColumn && !isTimeNumeric(c) && !idCols.has(c)
//   );



//   const needsComplex =
//     dimensionCols.some(c => uniqSize(c) > MANY_CATS) ||
//     numericCols.filter(c => !isTimeNumeric(c)).length > MANY_METRIC;
//   const complexityHint = needsComplex ? 'complex' : 'simple';

//   const metricCols = numericCols.filter(c => !isTimeNumeric(c));
//   const magnitudeProfile = metricCols.reduce((out, col) => {
//     // const vals = data.map(r => +r[col]).filter(Number.isFinite);
//     const vals = data.map(r => (isNumeric(r[col]) ? +r[col] : NaN)).filter(Number.isFinite);
//     const max = Math.max(...vals, 0);
//     const min = Math.min(...vals, 0);
//     out[col] = {
//       digits_max: String(Math.floor(Math.abs(max))).length,
//       digits_min: String(Math.floor(Math.abs(min))).length,
//       // order_span: Math.log10(max || 1) -
//       //   Math.log10(Math.max(Math.abs(min) || 1, 1))

//       order_span: Math.log10(Math.max(Math.abs(max), 1e-6)) -
//         Math.log10(Math.max(Math.abs(min), 1e-6))
//     };
//     return out;
//   }, {});





//   /* ----- full-data JSON block for prompt ----------------------------------- */
//   const fullDatasetJson = JSON.stringify({
//     columns,   // keeps name, format, precision
//     rows       // every row exactly as returned by Snowflake
//   });


//   /*────────── Llama call – chart type shortlist ─────────────────────────*/


//   /* ───── build prompt for Llama (chart selector) ─────────────────────── */

//   const chartListBlock = chartTypes
//     .map(t => `• ${t.chart_name} — ${t.chart_structure}`)
//     .join('\n');

//   const chartSelectionPrompt = `
// You are the **Chart-Picker** for an analytics dashboard.

// <business_question>
// ${question}
// </business_question>

// <context>
// complexity        = "${complexityHint}"
// measure_count     = ${measureCols.length}
// magnitude_profile = ${JSON.stringify(magnitudeProfile, null, 2)}
// </context>

// <dataset_full>
// ${fullDatasetJson}            <!-- every column & row -->
// </dataset_full>

// <available_chart_types>
// ${chartListBlock}
// </available_chart_types>

// <selection_rules>
// 1. Inspect every column and every row inside <dataset_full>.
// 2. Internally consider up to **three** chart types that best visualise that data.
// 3. Reject any chart that plots two numeric series on the same axis if their
//    "order_span" differs by 3 + digits.
// 4. If measure_count = 1 → prefer single-series charts (Column, Bar, Line, Pie).
// 5. If measure_count ≥ 2 → prefer comparative charts (Grouped Bar, Mixed, Multi-Axis).
// 6. Only use chart names that appear **verbatim** in <available_chart_types>.
// 7. A “Grouped Bar” chart is OK with time columns **as long as**
//   the matrix is not huge (>150 bars) or mostly empty.
// 8. Output exactly: {"charts":["<best_chart>", "<second_best>", "<third_best>"]}
// 9. If the dataset has ≥2 numeric measures:
//    – Prefer “Grouped Bar” unless the largest measure is >50 % higher than the smallest,
//      in which case prefer “Multi Axis Bar Bar” OR "Mixed Chart".
//    – Do not suggest single-series charts.

// Think silently; reveal only the JSON.
// `;


//   // const chartsResp = await callLlama4Scout(chartSelectionPrompt);

//   let chartsResp;
//   try {
//     step('LLAMA prompt bytes', chartSelectionPrompt.length);
//     chartsResp = await callLlama4Scout(chartSelectionPrompt);
//     step('LLAMA raw response', chartsResp);

//   } catch (e) {
//     console.error('Llama selection failed →', e);
//     chartsResp = {};                               // empty stub
//   }




//   // const parsedCharts = extractFirstJson(chartsResp, 'charts');
//   const parsedCharts = extractFirstJson(
//     typeof chartsResp === 'string' ? { generation: chartsResp } : chartsResp,
//     'charts'
//   );
//   const validChartNames = chartTypes.map(t => t.chart_name);

//   // helper: squash whitespace & lowercase
//   const norm = s => s.replace(/\s+/g, ' ').trim().toLowerCase();


//   const normalisedValid = new Map(          // db-name → canonical-name
//     validChartNames.map(n => [norm(n), n])
//   );

//   /*────────── DEBUG: trace LLM thinking ──────────*/
//   console.log('\n—— Llama-Chart-Picker RAW ——');
//   console.log(typeof chartsResp === 'string'
//     ? chartsResp
//     : chartsResp.generation || chartsResp);

//   console.log('\n—— Parsed chart list ——');
//   console.log(parsedCharts?.charts || []);

//   console.log('Measures :', measureCols);
//   console.log('Dimensions:', dimensionCols, '\n');
//   /*───────────────────────────────────────────────*/


//   let aiChoices = (parsedCharts?.charts || [])
//     .map(norm)

//     .map(n => normalisedValid.get(n)            // exact match
//       ?? normalisedValid.get(n.replace(/ chart$/, ''))) // tolerates missing word
//     .slice(0, 4);


//   step('LLAMA normalised choices', aiChoices);


//   const chart_prompt_tokens = Number(chartsResp?.prompt_token_count || 0);
//   const chart_completion_tokens = Number(chartsResp?.generation_token_count || 0);


//   /* --------------------------------------------------------------- */
//   /*  QUICK unique-count helpers used by the “overcrowded” heuristic */
//   /* --------------------------------------------------------------- */
//   const uniqCount = col =>
//     col ? new Set(data.map(r => r[col])).size : 0;

//   /*   Pick the first dimension as “category”, the second (if any)
//        as “group” – exactly how a grouped-bar would use them.        */
//   const catCol = dimensionCols[0];
//   const groupCol = dimensionCols[1] ?? null;

//   const numCategories = uniqCount(catCol);             // e.g.  24 products
//   const numGroups = uniqCount(groupCol) || 1;       // e.g.  50 states

//   const safeNumber = v => (isNumeric(v) ? Number(v) : 0);

//   const multiDims = dimensionCols.length >= 2;

//   /* -------------------------------------------------------------- *
//   *  Estimate how many cat × grp cells actually carry a value
//   * -------------------------------------------------------------- */
//   function matrixCoverage(catCol, grpCol, metricCol) {
//     if (!grpCol) return 1;                 // single-series → not sparse
//     const seen = new Set();             // unique cat|grp combos
//     let nonZero = 0;

//     data.forEach(r => {
//       const cat = r[catCol];
//       const grp = r[grpCol];
//       if (cat == null || grp == null) return;
//       seen.add(`${cat}|${grp}`);
//       if (safeNumber(r[metricCol]) !== 0) nonZero++;
//     });

//     const total = seen.size || 1;
//     return nonZero / total;                // 1 = dense, 0 = empty
//   }
//   const coverage = matrixCoverage(catCol, groupCol, bestValueColumn);
//   const isSparse = coverage < 0.4;         // tweak threshold as you like



//   /*──── deterministic filters & fallbacks (same as original) ────────────*/
//   const SINGLE_SERIES_CHARTS = new Set([
//     'Vertical Column Chart',
//     'Horizontal Bar Chart',
//     'Basic Line Chart',
//     'Pie Chart'
//   ]);
//   const MULTI_SERIES_CHARTS = new Set([
//     'Vertical Grouped Bar Chart',
//     'Multi Axis Bar Chart',
//     'Mixed Chart',
//     'Horizontal Grouped Bar Chart'
//   ]);

//   /* ─── “crowded chart” heuristics ──────────────────────────────── */
//   /*   Ncats × Ngroups > 150  OR  Ncats > 25  OR  Ngroups > 12      */
//   function isOvercrowded(nCats, nGroups) {
//     return nCats * nGroups > 150 || nCats > 25 || nGroups > 12;
//   }




//   /* 1️⃣  First, drop charts that don’t match the number-of-measures rule */
//   if (measureCols.length === 1) {
//     const hasTwoDims = dimensionCols.length >= 2;
//     aiChoices = aiChoices.filter(c =>
//       SINGLE_SERIES_CHARTS.has(c) ||
//       (hasTwoDims && /Grouped Bar Chart/i.test(c))      // allow grouped bars only if we truly have 2 dims
//     );
//   } else {
//     aiChoices = aiChoices.filter(c => MULTI_SERIES_CHARTS.has(c));

//     // /* NEW: drop grouped-bar if the payload is huge */
//     // if (isOvercrowded(numCategories, numGroups)) {
//     //   aiChoices = aiChoices.filter(c => !/Grouped Bar Chart/i.test(c));
//     //   // guarantee we still have something
//     //   if (!aiChoices.length) aiChoices = ['Mixed Chart', 'Multi Axis Bar Chart'];
//     // }

//     //     /* NEW — drop grouped-bar if the matrix is too sparse */
//     // if (isSparse) {
//     //   aiChoices = aiChoices.filter(c => !/Grouped Bar Chart/i.test(c));
//     //   if (!aiChoices.length) aiChoices = ['Mixed Chart', 'Multi Axis Bar Chart'];
//     // }
//   }

//   /* --------------------------------------------------------------- *
//   *   UNIVERSAL “too-much / too-sparse” guard – applies to BOTH    *
//   *   single-measure and multi-measure paths above.                *
//   * --------------------------------------------------------------- */
//   if (isOvercrowded(numCategories, numGroups) || isSparse) {
//     aiChoices = aiChoices.filter(c => !/Grouped Bar Chart/i.test(c));
//     if (!aiChoices.length) aiChoices = ['Mixed Chart', 'Multi Axis Bar Chart'];
//   }



//   // step('POST measure-rule filter', aiChoices);


//   // /* 2️⃣  Don’t keep simple Column / Bar when a Grouped Bar is present */
//   // if (aiChoices.some(c => /Grouped Bar Chart/i.test(c))) {
//   //   aiChoices = aiChoices.filter(
//   //     c => !/^(Vertical Column Chart|Horizontal Bar Chart)$/i.test(c)
//   //   );
//   // }

//   // step('POST grouped-bar de-dupe', aiChoices);

//   /*─────────────────────────────────────────────────────────────*
//  *  MEASURE-COUNT CHART GATE (v2)                              *
//  *                                                             *
//  *  Rules                                                     *
//  *  ────────────────────────────────────────────────────────── *
//  *  • ≥2 measures, similar scale   → keep / inject Grouped Bar *
//  *  • ≥2 measures, wide scale gap  → keep / inject Multi Axis  *
//  *  • In either ≥2 case            → purge ALL single-series   *
//  *  • 1  measure                   → retain original logic     *
//  *─────────────────────────────────────────────────────────────*/

//   step('POST measure-count gate (v2)', aiChoices);

//   const maxVal = col => Math.max(...data.map(r => isNumeric(r[col]) ? r[col] : NaN).filter(Number.isFinite), 0);
//   // *** NEW *** wider-than-50-percent test
//   const isWideGap = (cols, threshold = 0.50) => {
//     const vals = cols.map(maxVal);
//     const hi = Math.max(...vals);
//     const lo = Math.min(...vals) || 1;            // avoid /0
//     return (hi - lo) / hi > threshold;
//   };


//   if (measureCols.length >= 2) {
//     const wideGap = isWideGap(measureCols);   // true → scales very different

//     /* ❶ Purge single-series chart types outright */
//     aiChoices = aiChoices.filter(c =>
//       !/^(Vertical Column Chart|Horizontal Bar Chart|Basic Line Chart|Pie Chart)$/i.test(c)
//     );

//     /* ❷ Decide which multi-series family to promote */
//     if (wideGap) {
//       /* Big scale mismatch → prefer Multi-Axis Bar Chart */
//       aiChoices = aiChoices.filter(c => !/Grouped Bar Chart/i.test(c));
//       if (!aiChoices.includes('Multi Axis Bar Chart')) {
//         aiChoices.unshift('Multi Axis Bar Chart');
//       }
//     } else {
//       /* Scales are close → prefer Grouped Bar Chart (vertical flavour) */
//       aiChoices = aiChoices.filter(c => !/Multi Axis Bar Chart/i.test(c));
//       if (!aiChoices.some(c => /Grouped Bar Chart/i.test(c))) {
//         aiChoices.unshift('Vertical Grouped Bar Chart');
//       }
//     }
//   } else {
//     /* measureCols.length === 1  → keep whatever single-series logic
//        you already had in later heuristics. */
//   }



//   step('POST measure-count gate DONE', aiChoices);


//   // ★ FIX: is there a *real* grouping dimension?
//   function hasMultiGroupCandidate(dimCols, data) {
//     if (!dimCols || dimCols.length < 2) return false;
//     const [catCol, grpCol] = dimCols;
//     const map = new Map();
//     for (const r of data) {
//       const c = r[catCol];
//       const g = r[grpCol];
//       if (c == null || g == null) continue;
//       if (!map.has(c)) map.set(c, new Set());
//       map.get(c).add(g);
//     }
//     // true only if at least one category links to >1 group
//     return [...map.values()].some(set => set.size > 1);
//   }



//   /* 3️⃣  Heuristic “special push” of Multi-Axis / Mixed / Grouped */
//   const digitLen = n => String(Math.floor(Math.abs(n))).length;
//   const digits = c => magnitudeProfile[c]?.digits_max ??
//     digitLen(Math.max(...data.map(r => isNumeric(r[c]) ? +r[c] : NaN).filter(Number.isFinite), 0));
//   const isPercent = c => getFmt(c) === '%';




//   const isCloseScale = (a, b, t = 0.30) => {
//     const hi = Math.max(maxVal(a), maxVal(b));
//     const lo = Math.min(maxVal(a), maxVal(b)) || 1;
//     return (hi - lo) / hi <= t;
//   };

//   let preferMultiAxis = false, preferMixed = false;
//   if (measureCols.length >= 3) preferMultiAxis = true;
//   else if (measureCols.length === 2) {
//     const [m0, m1] = measureCols;
//     const gap = Math.abs(digits(m0) - digits(m1));
//     if (isPercent(m0) || isPercent(m1)) preferMixed = true;
//     else if (gap >= 3) preferMultiAxis = true;
//   }

//   if (preferMixed) {
//     if (!aiChoices.includes('Mixed Chart')) aiChoices.unshift('Mixed Chart');
//   } else if (preferMultiAxis) {
//     if (!aiChoices.includes('Multi Axis Bar Chart')) aiChoices.unshift('Multi Axis Bar Chart');
//   } else {
//     // if (!aiChoices.includes('Vertical Grouped Bar Chart'))
//     //   aiChoices.unshift('Vertical Grouped Bar Chart');
//     // const multiDims = dimensionCols.length >= 2;
//     // if (multiDims) {
//     //   if (!aiChoices.includes('Vertical Grouped Bar Chart'))
//     //     aiChoices.unshift('Vertical Grouped Bar Chart');
//     // } else {
//     //   // single-dimension / single-measure → use a simple column chart instead
//     //   if (!aiChoices.includes('Vertical Column Chart'))
//     //     aiChoices.unshift('Vertical Column Chart');
//     // }

//     /* add Grouped Bar only when it’s allowed */
//     const canAddGrouped =
//       !isOvercrowded(numCategories, numGroups) && !isSparse;

//     // prefer grouped bar if we still have ≥2 dims **and** matrix isn’t huge/sparse
//     // if (multiDims && canAddGrouped) {
//     //   if (!aiChoices.includes('Vertical Grouped Bar Chart')) {
//     //     aiChoices.unshift('Vertical Grouped Bar Chart');
//     //   }
//     // } else {
//     //   // single-dimension / single-measure → use a simple column chart instead
//     //   if (!aiChoices.includes('Vertical Column Chart')) {
//     //     aiChoices.unshift('Vertical Column Chart');
//     //   }
//     // }

//     if (preferMixed) {
//       if (!aiChoices.includes('Mixed Chart')) {
//         aiChoices.unshift('Mixed Chart');
//       }
//     } else if (preferMultiAxis) {
//       if (!aiChoices.includes('Multi Axis Bar Chart')) {
//         aiChoices.unshift('Multi Axis Bar Chart');
//       }
//     }
//     // else {

//     //   /* add Grouped Bar only when it’s allowed */
//     //   const canAddGrouped =
//     //     !isOvercrowded(numCategories, numGroups) && !isSparse;

//     //   if (measureCols.length >= 2) {
//     //     // ── Single dimension **but** multiple measures ──
//     //     // Prefer multi-series charts; never inject single-series types.
//     //     if (!aiChoices.includes('Mixed Chart')) {
//     //       aiChoices.unshift('Mixed Chart');
//     //     }
//     //     if (!aiChoices.includes('Multi Axis Bar Chart')) {
//     //       aiChoices.push('Multi Axis Bar Chart');   // keep both options
//     //     }
//     //   } else {
//     //     // ── Genuine one-measure case ──
//     //     // Prefer grouped bar if we still have ≥2 dims **and** matrix isn’t huge/sparse
//     //     if (multiDims && canAddGrouped) {
//     //       if (!aiChoices.includes('Vertical Grouped Bar Chart')) {
//     //         aiChoices.unshift('Vertical Grouped Bar Chart');
//     //       }
//     //     } else {
//     //       // Single dimension / single measure → simple column chart
//     //       if (!aiChoices.includes('Vertical Column Chart')) {
//     //         aiChoices.unshift('Vertical Column Chart');
//     //       }
//     //     }
//     //   }
//     // }
//     else {
//     // ── Genuine one-measure case ──
//     // Only inject a Grouped Bar if we truly have a usable grouping dimension:
//     //   • at least one secondary dimension
//     //   • some category has >1 distinct group value in that dimension
//     //   • dataset not overcrowded/sparse
//     const hasGroup = hasMultiGroupCandidate(bestCategoryColumn, secondaryDimensions, data); // ★ FIX

//     if (multiDims && canAddGrouped && hasGroup) {
//       if (!aiChoices.includes('Vertical Grouped Bar Chart')) {
//         aiChoices.unshift('Vertical Grouped Bar Chart');
//       }
//     } else {
//       // Single dimension / single measure → simple column chart
//       if (!aiChoices.includes('Vertical Column Chart')) {
//         aiChoices.unshift('Vertical Column Chart');
//       }
//     }
//   }

//   }

//   step('POST heuristic push', aiChoices);

//   /* ------------------------------------------------------------------ */
//   /* 4️⃣  FINAL SAFETY-NET                                              */
//   /*    – if all the pruning above killed the list,                     */
//   /*      inject sensible defaults **and remember that we did**.        */
//   /* ------------------------------------------------------------------ */
//   let fallbackUsed = false;
//   if (!aiChoices.length) {
//     aiChoices = measureCols.length === 1
//       ? ['Vertical Column Chart', 'Horizontal Bar Chart']          // 1 measure
//       : ['Mixed Chart', 'Multi Axis Bar Chart'];                   // ≥2 measures
//     step('FALLBACK injected', aiChoices)
//     fallbackUsed = true;
//   }

//   /* 5️⃣  If a fallback was injected, never add Grouped charts          */
//   /*     (they cause the “all-zeros” matrix you’ve seen).              */
//   if (fallbackUsed) {
//     aiChoices = aiChoices.filter(c => !/Grouped Bar Chart/i.test(c));
//   }

//   /* 6️⃣  Build the normalised set that drives the mapping loop */
//   // const aiChoiceSet = new Set(aiChoices.map(norm));
//   /*────────── mapping helpers ───────────────────────────────────────────*/


//   const aiChoiceSet = new Set(aiChoices.map(norm));
//   /*────────── mapping helpers ───────────────────────────────────────────*/




//   const countLikeRe = /(^|_)row_?count$|_cnt$/i;
//   const priceLikeRe = /price|unit.*price|rate|percent(age)?|cost/i;

//   const aggregateByCategory = (
//     catCol,
//     valCol,
//     useAvg = false,
//     useCount = false
//   ) => {
//     const sum = {}, cnt = {};
//     data.forEach(r => {
//       const k = r[catCol];
//       if (k == null) return;
//       if (useCount) sum[k] = (sum[k] || 0) + 1;
//       else sum[k] = (sum[k] || 0) + safeNumber(r[valCol]);
//       cnt[k] = (cnt[k] || 0) + 1;
//     });
//     return {
//       categories: Object.keys(sum),
//       values: Object.keys(sum).map(k => (useAvg ? sum[k] / cnt[k] : sum[k]))
//     };
//   };

//   const getUnique = col =>
//     [...new Set(data.map(r => r[col]).filter(v => v != null))].sort();

//   const parseStruct = s => {
//     try { return typeof s === 'string' ? JSON.parse(s) : s; }
//     catch { return {}; }
//   };

//   /*────────── build chart mappings ───────────────────────────────────────*/
//   const chart_types = [];
//   const chart_type_mappings = [];
//   const chart_types_seen = new Set();   // NEW


//   /*───────────────────────────────────────────────────────────────────────────*
//    *                BUILD CHART-TYPE MAPPINGS  (unchanged header)             *
//    *───────────────────────────────────────────────────────────────────────────*/


//   for (const cTypeObj of chartTypes) {

//     // step('MAPPING 👉', cTypeObj.chart_name);
//     // if (!aiChoiceSet.has(norm(cTypeObj.chart_name))) continue;


//     // const chartName = cTypeObj.chart_name;
//     // const chartStructure = parseStruct(cTypeObj.chart_structure);

//     // step('SKIPPED – no data', chartName);


//     /* ❶ ———————— chart under evaluation ———————— */
//     const chartName = cTypeObj.chart_name;
//     if (!aiChoiceSet.has(norm(chartName))) {
//       step('SKIPPED - not in aiChoices', chartName);
//       continue;
//     }
//     step('MAPPING 👉', chartName);


//     const chartStructure = parseStruct(cTypeObj.chart_structure);

//     if (!['value', 'category'].includes(chartStructure.xAxis) ||
//       !['value', 'category'].includes(chartStructure.yAxis)) {
//       chartStructure.xAxis = 'category';
//       chartStructure.yAxis = 'value';
//     }

//     const mapping = {};

//     // /* ▸ Horizontal Bar Chart */
//     // if (/Horizontal Bar Chart/i.test(chartName)) {
//     //   const catKey =
//     //     chartStructure.yAxis === 'category' ? bestCategoryColumn : bestValueColumn;
//     //   const valKey =
//     //     chartStructure.xAxis === 'value' ? bestValueColumn : bestCategoryColumn;

//     //   const agg = trimAgg(
//     //     aggregateByCategory(
//     //       catKey, valKey,
//     //       priceLikeRe.test(valKey),
//     //       countLikeRe.test(valKey)
//     //     )
//     //   );

//     //   // if (!agg.categories.length) continue;

//     //   if (!agg.categories.length) {
//     //     step('SKIPPED - no data', chartName);
//     //     continue;
//     //   }

//     //   Object.assign(mapping, {
//     //     xAxis: valKey,
//     //     yAxis: catKey,
//     //     xValues: agg.values,
//     //     yValues: agg.categories,
//     //     valueFormat: getFmt(valKey)
//     //   });
//     // }

//     // /* ▸ Vertical Column Chart */
//     // else if (/Vertical Column Chart/i.test(chartName)) {
//     //   const catKey =
//     //     chartStructure.xAxis === 'category' ? bestCategoryColumn : bestValueColumn;
//     //   const valKey =
//     //     chartStructure.yAxis === 'value' ? bestValueColumn : bestCategoryColumn;

//     //   const agg = trimAgg(
//     //     aggregateByCategory(catKey, valKey, priceLikeRe.test(valKey), false)
//     //   );

//     //   if (!agg.categories.length) {
//     //     step('SKIPPED - no data', chartName);
//     //     continue;
//     //   }

//     //   Object.assign(mapping, {
//     //     xAxis: catKey,
//     //     yAxis: valKey,
//     //     xValues: agg.categories,
//     //     yValues: agg.values,
//     //     valueFormat: getFmt(valKey)
//     //   });
//     // }

//     /* ▸ Horizontal Bar Chart
//    -------------------------------------------------------------- */
//     if (/Horizontal Bar Chart/i.test(chartName)) {
//       const catKey =
//         chartStructure.yAxis === 'category' ? bestCategoryColumn : bestValueColumn;
//       const valKey =
//         chartStructure.xAxis === 'value' ? bestValueColumn : bestCategoryColumn;

//       /* NEW — one category per row? then plot raw rows */
//       if (uniqSize(catKey) === data.length) {
//         // sort bars largest-first
//         const sorted = data
//           .slice()
//           .sort((a, b) => safeNumber(b[valKey]) - safeNumber(a[valKey]));

//         Object.assign(mapping, {
//           xAxis: valKey,
//           yAxis: catKey,
//           xValues: sorted.map(r => safeNumber(r[valKey])),
//           yValues: sorted.map(r => r[catKey]),
//           valueFormat: getFmt(valKey)
//         });
//       } else {
//         /* original aggregated path */
//         const agg = trimAgg(
//           aggregateByCategory(
//             catKey,
//             valKey,
//             priceLikeRe.test(valKey),
//             countLikeRe.test(valKey)
//           )
//         );
//         if (!agg.categories.length) {
//           step('SKIPPED - no data', chartName);
//           continue;
//         }
//         Object.assign(mapping, {
//           xAxis: valKey,
//           yAxis: catKey,
//           xValues: agg.values,
//           yValues: agg.categories,
//           valueFormat: getFmt(valKey)
//         });
//       }
//     }

//     /* ▸ Vertical Column Chart
//        -------------------------------------------------------------- */
//     else if (/Vertical Column Chart/i.test(chartName)) {
//       const catKey =
//         chartStructure.xAxis === 'category' ? bestCategoryColumn : bestValueColumn;
//       const valKey =
//         chartStructure.yAxis === 'value' ? bestValueColumn : bestCategoryColumn;

//       if (uniqSize(catKey) === data.length) {
//         /* one row per category → plot rows directly, keep temporal order */
//         const sorted = data
//           .slice()
//           .sort((a, b) => (+a[catKey]) - (+b[catKey]));

//         Object.assign(mapping, {
//           xAxis: catKey,
//           yAxis: valKey,
//           xValues: sorted.map(r => r[catKey]),
//           yValues: sorted.map(r => safeNumber(r[valKey])),
//           valueFormat: getFmt(valKey)
//         });
//       } else {
//         /* aggregated path (unchanged) */
//         const agg = trimAgg(
//           aggregateByCategory(catKey, valKey,
//             priceLikeRe.test(valKey), countLikeRe.test(valKey))
//         );
//         if (!agg.categories.length) {
//           step('SKIPPED - no data', chartName);
//           continue;
//         }
//         Object.assign(mapping, {
//           xAxis: catKey,
//           yAxis: valKey,
//           xValues: agg.categories,
//           yValues: agg.values,
//           valueFormat: getFmt(valKey)
//         });
//       }
//     }

//     /* ▸ Basic Line Chart
//        -------------------------------------------------------------- */
//     else if (/Basic Line Chart/i.test(chartName)) {
//       if (uniqSize(bestCategoryColumn) === data.length) {
//         /* direct plot */
//         const sorted = data
//           .slice()
//           .sort((a, b) => {
//             const da = new Date(a[bestCategoryColumn]),
//               db = new Date(b[bestCategoryColumn]);
//             return !isNaN(da) && !isNaN(db)
//               ? da - db
//               : String(a[bestCategoryColumn]).localeCompare(String(b[bestCategoryColumn]));
//           });

//         Object.assign(mapping, {
//           xAxis: bestCategoryColumn,
//           yAxis: bestValueColumn,
//           xValues: sorted.map(r => r[bestCategoryColumn]),
//           yValues: sorted.map(r => safeNumber(r[bestValueColumn])),
//           valueFormat: getFmt(bestValueColumn)
//         });
//       } else {
//         /* aggregate-then-sort (previous logic) */
//         const agg = trimAgg(aggregateByCategory(bestCategoryColumn, bestValueColumn));
//         if (!agg.categories.length) {
//           step('SKIPPED - no data', chartName);
//           continue;
//         }
//         const sorted = agg.categories
//           .map((c, i) => ({ c, v: agg.values[i] }))
//           .sort((a, b) => {
//             const da = new Date(a.c), db = new Date(b.c);
//             return !isNaN(da) && !isNaN(db)
//               ? da - db
//               : String(a.c).localeCompare(String(b.c));
//           });

//         Object.assign(mapping, {
//           xAxis: bestCategoryColumn,
//           yAxis: bestValueColumn,
//           xValues: sorted.map(o => o.c),
//           yValues: sorted.map(o => o.v),
//           valueFormat: getFmt(bestValueColumn)
//         });
//       }
//     }

//     /* ▸ Pie Chart
//        -------------------------------------------------------------- */
//     else if (/Pie Chart/i.test(chartName)) {
//       if (uniqSize(bestCategoryColumn) === data.length) {
//         /* direct rows */
//         mapping.data = data.map(r => ({
//           name: r[bestCategoryColumn],
//           value: safeNumber(r[bestValueColumn])
//         })).sort((a, b) => b.value - a.value);
//       } else {
//         const agg = trimAgg(aggregateByCategory(bestCategoryColumn, bestValueColumn));
//         if (!agg.categories.length) {
//           step('SKIPPED - no data', chartName);
//           continue;
//         }
//         mapping.data = agg.categories
//           .map((n, i) => ({ name: n, value: agg.values[i] }))
//           .sort((a, b) => b.value - a.value);
//       }
//       mapping.valueFormat = getFmt(bestValueColumn);
//     }



//     /* ▸ Horizontal Grouped Bar Chart
//    -------------------------------------------------------------- */
//     else if (/Horizontal Grouped Bar Chart/i.test(chartName)) {

//       step('BUILD >> H-GroupedBar', { dims: secondaryDimensions });

//       /* ❶  pick a NON-temporal grouping dimension (series) */
//       // Prefer non-temporal string dims, but fall back to temporal (e.g. YEAR)
//       let groupingDim = secondaryDimensions.find(
//         c => !isTemporal(c) && stringCols.includes(c)
//       ) || secondaryDimensions.find(c => isTemporal(c));

//       /* ❷  sparsity check – make sure at least one category has ≥2 groups */
//       if (groupingDim) {
//         const pairs = {};
//         data.forEach(r => {
//           const cat = r[bestCategoryColumn];
//           const grp = r[groupingDim];
//           (pairs[cat] ||= new Set()).add(grp);
//         });
//         if (!Object.values(pairs).some(set => set.size > 1)) groupingDim = null;
//       }

//       /* ❸  auto-swap if categories > groups */
//       let catCol = bestCategoryColumn;
//       if (groupingDim && uniqSize(catCol) > uniqSize(groupingDim)) {
//         [catCol, groupingDim] = [groupingDim, catCol];
//       }

//       /* ❹  decide x-axis categories (TOP-N by metric) */
//       const cats = topNCategoriesByMetric(catCol, bestValueColumn);

//       /* ----------   🚦 BUILD MAPPING   ---------- */
//       if (groupingDim) {
//         const groups = getUnique(groupingDim);

//         mapping.series = groups.map(g => ({
//           name: String(g),
//           type: 'bar',
//           data: cats.map(cat => ({
//             name: cat,
//             value: data
//               .filter(r => String(r[catCol]) === String(cat) && r[groupingDim] === g)
//               .reduce((s, r) => s + safeNumber(r[bestValueColumn]), 0)
//           })),
//           format: getFmt(bestValueColumn)
//         }));

//         mapping.yAxis = catCol;          // cats on Y
//         mapping.xAxis = bestValueColumn; // values on X
//         mapping.valueFormat = getFmt(bestValueColumn);
//       } else {
//         /* fallback: multiple measures, same logic as before */
//         // const measures = [bestValueColumn, ...secondaryMeasures]
//         //   .filter(m => getFmt(m) === getFmt(bestValueColumn));

//            const measures = [bestValueColumn, ...secondaryMeasures]
//       .filter(m => getFmt(m) === getFmt(bestValueColumn));

//     if (measures.length < 2) {
//       step('SKIPPED – no grouping & <2 measures', chartName);    // ★ NEW
//       continue;                                                  // ★ CHANGED
//     }
//         // if (measures.length < 2) continue;
//         if (measures.length === 0) continue; // allow single-measure grouped bars
//         mapping.series = measures.map(m => ({
//           name: m,
//           type: 'bar',
//           data: cats.map(cat => ({
//             name: cat,
//             value: data
//               .filter(r => r[catCol] === cat)
//               .reduce((s, r) => s + safeNumber(r[m]), 0)
//           })),
//           format: getFmt(m)
//         }));
//         mapping.yAxis = catCol;
//         mapping.xAxis = 'value';
//       }
//     }


//     /* ▸ Vertical Grouped Bar Chart
//        -------------------------------------------------------------- */
//     else if (/Vertical Grouped Bar Chart/i.test(chartName)) {

//       step('BUILD >> V-GroupedBar', { dims: secondaryDimensions });

//       /* ❶  grouping dimension (series) */
//       let groupingDim = secondaryDimensions.find(
//         c => !isTemporal(c) && stringCols.includes(c)
//       ) || secondaryDimensions.find(c => isTemporal(c));

//       /* ❷  sparsity check */
//       if (groupingDim) {
//         const pairs = {};
//         data.forEach(r => {
//           const cat = r[bestCategoryColumn];
//           const grp = r[groupingDim];
//           (pairs[cat] ||= new Set()).add(grp);
//         });
//         if (!Object.values(pairs).some(set => set.size > 1)) groupingDim = null;
//       }

//       /* ❸  auto-swap: put *more* values on x-axis, fewer on legend */
//       let catCol = bestCategoryColumn;
//       if (groupingDim && uniqSize(catCol) > uniqSize(groupingDim)) {
//         [catCol, groupingDim] = [groupingDim, catCol];
//       }

//       /* ❹  top-N categories */
//       const cats = topNCategoriesByMetric(catCol, bestValueColumn);

//       /* ----------   🚦 BUILD MAPPING   ---------- */
//       if (groupingDim) {
//         const groups = getUnique(groupingDim);

//         mapping.series = groups.map(g => ({
//           name: String(g),
//           type: 'bar',
//           data: cats.map(cat => ({
//             name: cat,
//             value: data
//               .filter(r => String(r[catCol]) === String(cat) && r[groupingDim] === g)
//               .reduce((s, r) => s + safeNumber(r[bestValueColumn]), 0)
//           })),
//           format: getFmt(bestValueColumn)
//         }));

//         mapping.xAxis = catCol;          // cats on X
//         mapping.yAxis = bestValueColumn; // values on Y
//         mapping.valueFormat = getFmt(bestValueColumn);
//       } else {
//         /* fallback: multiple measures */
//         // const measures = [bestValueColumn, ...secondaryMeasures]
//         //   .filter(m => getFmt(m) === getFmt(bestValueColumn));

//         const measures = [bestValueColumn, ...secondaryMeasures]
//           .filter(m => getFmt(m) === getFmt(bestValueColumn));

//         if (measures.length < 2) {
//           step('SKIPPED – no grouping & <2 measures', chartName);    // ★ NEW
//           continue;                                                  // ★ CHANGED
//         }
//         // if (measures.length < 2) continue;
//         if (measures.length === 0) continue; // allow single-measure grouped bars
//         mapping.series = measures.map(m => ({
//           name: m,
//           type: 'bar',
//           data: cats.map(cat => ({
//             name: cat,
//             value: data
//               .filter(r => r[catCol] === cat)
//               .reduce((s, r) => s + safeNumber(r[m]), 0)
//           })),
//           format: getFmt(m)
//         }));
//         mapping.xAxis = catCol;
//         mapping.yAxis = 'value';
//       }
//     }


//     // /* ▸ Multi Axis Bar Chart
//     //    -------------------------------------------------------------- */
//     // else if (/Multi Axis Bar Chart/i.test(chartName)) {

//     //   step('BUILD >> MultiAxis', { measures: [bestValueColumn, ...secondaryMeasures].length });

//     //   let categoryDim = !isTemporal(bestCategoryColumn)
//     //     ? bestCategoryColumn
//     //     : dimensionCols.find(c => !isTemporal(c)) || bestCategoryColumn;

//     //   const measures = [bestValueColumn, ...secondaryMeasures].slice(0, 3);
//     //   if (measures.length < 2 || uniqSize(categoryDim) === 0) {
//     //     step('SKIPPED – need ≥2 measures', 'MultiAxis');
//     //     continue;
//     //   }

//     //   /* ──────────────────  decide whether to share one Y-axis  ────────────────── */
//     //   //
//     //   // Goal
//     //   // ----
//     //   // • Use a single axis when  ➜  units match **and** the scales are “close”.
//     //   // • “Close” means   (hi-lo)/hi  ≤ 45 %   **or**   < 0.5 orders-of-magnitude.
//     //   // • Always keep ≤3 measures on one axis; >3 gets cluttered anyway.
//     //   // -------------------------------------------------------------------------- */

//     //   // 1. Do all measures use the same display format?  (e.g. all “$”)
//     //   const sameFmt = measures.every(m => getFmt(m) === getFmt(measures[0]));

//     //   // 2. Find the global maximum & minimum across the chosen measures
//     //   const vals = measures.map(maxVal);          // max value in each measure
//     //   const hi = Math.max(...vals);
//     //   const lo = Math.min(...vals) || 1;        // guard   lo→1  to avoid /0

//     //   // 3. Percentage-gap test  (≤ 45 % difference is “close”)
//     //   const closeScale = (hi - lo) / hi <= 0.45;

//     //   // 4. Order-of-magnitude gap  ( < 10^0.5  ≈ 3× difference )
//     //   const gapOrders = Math.log10(hi) - Math.log10(lo);

//     //   // 5. Force single axis if everything’s very similar and there aren’t many series
//     //   const forceSingleAxis = sameFmt && gapOrders < 0.5 && measures.length <= 3;

//     //   // 6. Final decision used later when building `yAxisFormats` & `series`
//     //   const useSingle = forceSingleAxis || (sameFmt && closeScale);

//     //   if (uniqSize(categoryDim) > MAX_BARS && secondaryDimensions.length) {
//     //     const alt = secondaryDimensions.find(c => !isTemporal(c) && uniqSize(c) <= MAX_BARS);
//     //     if (alt) categoryDim = alt;
//     //   }

//     //   const categories = topCategories(categoryDim);
//     //   if (!categories.length) {
//     //     step('SKIPPED – no data', 'MultiAxis');
//     //     continue;
//     //   }

//     //   // const sameFmt = measures.every(m => getFmt(m) === getFmt(measures[0]));
//     //   // const gapOrders = Math.log10(hi) - Math.log10(lo);
//     //   // const forceSingleAxis = sameFmt && gapOrders < 0.5 && measures.length <= 3;
//     //   // const useSingle = forceSingleAxis || (sameFmt && closeScale);
//     //   // // const closeScale = measures.every(m => isCloseScale(m, measures[0]));
//     //   // const closeScale = measures.every(m => isCloseScale(m, measures[0], 0.45)); // 45 % gap OK


//     //   mapping.xAxis = categoryDim;
//     //   mapping.xValues = categories;
//     //   // mapping.yAxisFormats = useSingle ? [getFmt(measures[0])] : measures.map(getFmt);
//     //   // mapping.yAxes = measures;

//     //   mapping.yAxisFormats = useSingle
//     //     ? [getFmt(measures[0])]          // one format → one axis
//     //     : measures.map(getFmt);

//     //   /*  single axis? then collapse the label list too  */
//     //   mapping.yAxes = useSingle
//     //     ? [measures.join(" / ")]         // e.g.  "TOTAL_SALES / TOTAL_TARGET"
//     //     : measures;

//     //   mapping.series = measures.map((m, idx) => ({
//     //     name: m,
//     //     type: 'bar',
//     //     yAxisIndex: useSingle ? 0 : idx,
//     //     format: getFmt(m),
//     //     data: categories.map(cat => ({
//     //       name: cat,
//     //       value: data
//     //         // .filter(r => r[categoryDim] === cat)
//     //         .filter(r => String(r[categoryDim]) === String(cat))
//     //         .reduce((s, r) => s + safeNumber(r[m]), 0)
//     //     }))
//     //   }));

//     //   step('MAPPED ✔', 'MultiAxis');
//     // }

//     /* ▸ Mixed Chart (Bar + Line)
//        -------------------------------------------------------------- */
//     else if (/Mixed Chart/i.test(chartName)) {

//       step('BUILD >> MixedChart', { measures: measureCols.length });

//       if (measureCols.length < 2) {
//         step('SKIPPED – need ≥2 measures', 'MixedChart');
//         continue;
//       }

//       let categoryDim = !isTemporal(bestCategoryColumn)
//         ? bestCategoryColumn
//         : dimensionCols.find(c => !isTemporal(c)) || bestCategoryColumn;

//       if (uniqSize(categoryDim) > MAX_BARS && secondaryDimensions.length) {
//         const alt = secondaryDimensions.find(c => !isTemporal(c) && uniqSize(c) <= MAX_BARS);
//         if (alt) categoryDim = alt;
//       }

//       const barMetric = secondaryMeasures[0] || measureCols.find(m => m !== bestValueColumn);
//       const lineMetric1 = bestValueColumn;
//       const lineMetric2 = secondaryMeasures.find(m => m !== barMetric);

//       if (!barMetric || !lineMetric1) {
//         step('SKIPPED – metric pick failed', 'MixedChart');
//         continue;
//       }

//       const categories = topCategories(categoryDim);
//       if (!categories.length) {
//         step('SKIPPED – no data', 'MixedChart');
//         continue;
//       }

//       const sortCats = cats => {
//         const isDate = d => !isNaN(new Date(d));
//         return isDate(cats[0])
//           ? [...cats].sort((a, b) => new Date(a) - new Date(b))
//           : cats;
//       };
//       const xCats = sortCats(categories);

//       const sumFor = (cat, metric) =>
//         data
//           .filter(r => r[categoryDim] === cat)
//           .reduce((s, r) => s + safeNumber(r[metric]), 0);

//       mapping.xAxis = xCats;

//       mapping.barData = [{
//         name: barMetric,
//         data: xCats.map(cat => sumFor(cat, barMetric)),
//         format: getFmt(barMetric)
//       }];

//       mapping.lineData = [{
//         name: lineMetric1,
//         data: xCats.map(cat => sumFor(cat, lineMetric1)),
//         format: getFmt(lineMetric1)
//       }];

//       if (lineMetric2 && lineMetric2 !== lineMetric1) {
//         mapping.lineData.push({
//           name: lineMetric2,
//           data: xCats.map(cat => sumFor(cat, lineMetric2)),
//           format: getFmt(lineMetric2)
//         });
//       }

//       mapping.barFormat = getFmt(barMetric);
//       mapping.lineFormat = mapping.lineData.map(ld => ld.format);

//       step('MAPPED ✔', 'MixedChart');
//     }


//     /* ▸ Multi Axis Bar Chart
//     -------------------------------------------------------------- */
//     else if (/Multi Axis Bar Chart/i.test(chartName)) {

//       step('BUILD >> MultiAxis', { measures: [bestValueColumn, ...secondaryMeasures].length });

//       /* ---------- 1. pick x-dimension ---------- */
//       let categoryDim = !isTemporal(bestCategoryColumn)
//         ? bestCategoryColumn
//         : dimensionCols.find(c => !isTemporal(c)) || bestCategoryColumn;

//       /* at most three measures */
//       const measures = [bestValueColumn, ...secondaryMeasures].slice(0, 3);
//       if (measures.length < 2 || uniqSize(categoryDim) === 0) {
//         step('SKIPPED – need ≥2 measures', 'MultiAxis');
//         continue;
//       }

//       /* ---------- 2. “one axis or many?” test  ---------- */
//       const sameFmt = measures.every(m => getFmt(m) === getFmt(measures[0]));
//       const vals = measures.map(maxVal);           // per-series maxima
//       const hi = Math.max(...vals);
//       const lo = Math.min(...vals.filter(v => v > 0)) || 1;   // avoid /0
//       const hiLoRatio = hi / lo;                        // e.g. 1.5  → very close

//       /* NEW rule: share one axis if same unit **and** hi < 2 × lo */
//       const useSingle = sameFmt && hiLoRatio <= 2;

//       /* ---------- 3. get categories ---------- */
//       if (uniqSize(categoryDim) > MAX_BARS && secondaryDimensions.length) {
//         const alt = secondaryDimensions.find(c => !isTemporal(c) && uniqSize(c) <= MAX_BARS);
//         if (alt) categoryDim = alt;
//       }
//       const categories = topCategories(categoryDim);
//       if (!categories.length) {
//         step('SKIPPED – no data', 'MultiAxis');
//         continue;
//       }

//       /* ---------- 4. build mapping ---------- */
//       mapping.xAxis = categoryDim;
//       mapping.xValues = categories;

//       mapping.yAxisFormats = useSingle
//         ? [getFmt(measures[0])]
//         : measures.map(getFmt);

//       mapping.yAxes = useSingle
//         ? [measures.join(' / ')]
//         : measures;

//       mapping.series = measures.map((m, idx) => ({
//         name: m,
//         type: 'bar',
//         yAxisIndex: useSingle ? 0 : idx,     // keep back-end index!
//         format: getFmt(m),
//         data: categories.map(cat => ({
//           name: cat,
//           value: data
//             .filter(r => String(r[categoryDim]) === String(cat))
//             .reduce((s, r) => s + safeNumber(r[m]), 0)
//         }))
//       }));

//       /* expose min-value hint so the UI can start axes at zero */
//       mapping.yAxisMins = measures.map(m =>
//         Math.min(...mapping.series.find(s => s.name === m).data.map(d => d.value))
//       );

//       step('MAPPED ✔', 'MultiAxis');
//     }

//     // /* ▸ Mixed Chart (Bar + Line)
//     //    -------------------------------------------------------------- */
//     // else if (/Mixed Chart/i.test(chartName)) {

//     //   step('BUILD >> MixedChart', { measures: measureCols.length });

//     //   if (measureCols.length < 2) {
//     //     step('SKIPPED – need ≥2 measures', 'MixedChart');
//     //     continue;
//     //   }

//     //   /* ----- category dimension ----- */
//     //   let categoryDim = !isTemporal(bestCategoryColumn)
//     //     ? bestCategoryColumn
//     //     : dimensionCols.find(c => !isTemporal(c)) || bestCategoryColumn;

//     //   if (uniqSize(categoryDim) > MAX_BARS && secondaryDimensions.length) {
//     //     const alt = secondaryDimensions.find(c => !isTemporal(c) && uniqSize(c) <= MAX_BARS);
//     //     if (alt) categoryDim = alt;
//     //   }

//     //   /* ----- helpers ----- */
//     //   const isPct = m => getFmt(m) === '%' || /pct|percent|rate/i.test(m);
//     //   const sumFor = (cat, metric) =>
//     //     data
//     //       .filter(r => r[categoryDim] === cat)
//     //       .reduce((s, r) => s + safeNumber(r[metric]), 0);

//     //   /* ---------- 1. pick metrics (bars vs lines) ---------- */
//     //   // 1️⃣  barMetric → biggest non-percentage measure
//     //   const nonPct = measureCols.filter(m => !isPct(m));
//     //   const barMetric = nonPct.sort((a, b) => maxVal(b) - maxVal(a))[0] || measureCols[0];

//     //   // 2️⃣  first percentage (or primary metric) → line 1
//     //   const lineMetric1 = measureCols.find(isPct) || bestValueColumn;

//     //   // 3️⃣  remaining measures, ranked by size
//     //   const remaining = measureCols
//     //     .filter(m => m !== barMetric && m !== lineMetric1)
//     //     .sort((a, b) => maxVal(b) - maxVal(a));

//     //   /* ---------- 2. split into stacked bars (≤3) + lines ---------- */
//     //   const barStack = [];
//     //   const lineSeries = [];

//     //   measureCols.forEach(m => {
//     //     if (barStack.length < 3 && getFmt(m) === getFmt(barMetric)) {
//     //       barStack.push(m);
//     //     } else {
//     //       lineSeries.push(m);
//     //     }
//     //   });

//     //   /* ---------- 3. build common axes ---------- */
//     //   const categories = topCategories(categoryDim);
//     //   if (!categories.length) {
//     //     step('SKIPPED – no data', 'MixedChart');
//     //     continue;
//     //   }
//     //   const sortCats = cats => {
//     //     const isDate = d => !isNaN(new Date(d));
//     //     return isDate(cats[0]) ? [...cats].sort((a, b) => new Date(a) - new Date(b)) : cats;
//     //   };
//     //   const xCats = sortCats(categories);

//     //   mapping.xAxis = xCats;

//     //   /* ---------- 4. bar series (stacked) ---------- */
//     //   mapping.barData = barStack.map(m => ({
//     //     name: m,
//     //     data: xCats.map(cat => sumFor(cat, m)),
//     //     format: getFmt(m),
//     //     stack: 'total'                // <<< enables stacking
//     //   }));

//     //   /* ---------- 5. line series ---------- */
//     //   mapping.lineData = lineSeries.map(m => ({
//     //     name: m,
//     //     data: xCats.map(cat => sumFor(cat, m)),
//     //     format: getFmt(m)
//     //   }));

//     //   mapping.barFormat = getFmt(barMetric);
//     //   mapping.lineFormat = mapping.lineData.map(ld => ld.format);

//     //   step('MAPPED ✔', 'MixedChart');
//     // }




//     // /* ▸ Basic Line Chart */
//     // else if (/Basic Line Chart/i.test(chartName)) {
//     //   const agg = trimAgg(aggregateByCategory(bestCategoryColumn, bestValueColumn));
//     //   // if (!agg.categories.length) continue;

//     //   if (!agg.categories.length) {
//     //     step('SKIPPED - no data', chartName);
//     //     continue;
//     //   }

//     //   const sorted = agg.categories
//     //     .map((c, i) => ({ c, v: agg.values[i] }))
//     //     .sort((a, b) => {
//     //       const da = new Date(a.c), db = new Date(b.c);
//     //       return !isNaN(da) && !isNaN(db)
//     //         ? da - db
//     //         : String(a.c).localeCompare(String(b.c));
//     //     });

//     //   Object.assign(mapping, {
//     //     xAxis: bestCategoryColumn,
//     //     yAxis: bestValueColumn,
//     //     xValues: sorted.map(o => o.c),
//     //     yValues: sorted.map(o => o.v),
//     //     valueFormat: getFmt(bestValueColumn)
//     //   });
//     // }

//     // /* ▸ Pie Chart */
//     // else if (/Pie Chart/i.test(chartName)) {
//     //   const agg = trimAgg(aggregateByCategory(bestCategoryColumn, bestValueColumn));
//     //   // if (!agg.categories.length) continue;

//     //   if (!agg.categories.length) {
//     //     step('SKIPPED - no data', chartName);
//     //     continue;
//     //   }
//     //   mapping.data = agg.categories
//     //     .map((n, i) => ({ name: n, value: agg.values[i] }))
//     //     .sort((a, b) => b.value - a.value);
//     //   mapping.valueFormat = getFmt(bestValueColumn);
//     // }

//     /* ▸ Horizontal Grouped Bar Chart */


//     /* ▸ push result */
//     // if (Object.keys(mapping).length) {
//     //   chart_type_mappings.push({
//     //     chart_type: chartName,
//     //     chart_name: `${bestValueColumn} by ${bestCategoryColumn}`,
//     //     mapping
//     //   });
//     //   chart_types.push(chartName);
//     // }
//     if (Object.keys(mapping).length && !chart_types_seen.has(chartName)) {
//       chart_type_mappings.push({
//         chart_type: chartName,
//         chart_name: `${bestValueColumn} by ${bestCategoryColumn}`,
//         mapping
//       });
//       chart_types.push(chartName);
//       chart_types_seen.add(chartName);          // avoid future duplicates

//       /* ❹ ———————— mapping accepted ———————— */
//       step('MAPPED ✔', chartName);
//     }
//   }

//   /*──── LAST-CHANCE SAFETY NET ───*/
//   if (!chart_type_mappings.length) {
//     ['Vertical Column Chart', 'Horizontal Bar Chart']
//       .forEach(name => {
//         if (chart_types_seen.has(name)) return;          // already have it
//         const obj = chartTypes.find(t => t.chart_name === name);
//         if (obj) {            // reuse existing mapping logic
//           aiChoiceSet.add(norm(name));
//           // rebuild mapping for this chart only
//           // (wrap your big switch into buildMappingForChartType() if you like,
//           // but copying 15 lines twice is fine for now)
//           const mapping = { /* same logic as earlier for this type */ };
//           if (Object.keys(mapping).length) {
//             chart_type_mappings.push({
//               chart_type: name,
//               chart_name: `${bestValueColumn} by ${bestCategoryColumn}`,
//               mapping
//             });
//             chart_types.push(name);
//             chart_types_seen.add(name);
//           }
//         }
//       });
//   }

//   /*───────────────────────────────────────────────────────────────*
//  *  FINAL PURGE — whenever ANY multi-series chart (Grouped ▸      *
//  *  Mixed ▸ Multi-Axis) is present, strip ALL single-axis charts. *
//  *───────────────────────────────────────────────────────────────*/
//   (() => {

//     const multiSeriesRe = /(Grouped Bar Chart|Mixed Chart|Multi Axis Bar Chart)/i;
//     const singleSeriesRe = /^(Vertical Column Chart|Horizontal Bar Chart|Basic Line Chart|Pie Chart)$/i;

//     if (chart_types.some(t => multiSeriesRe.test(t))) {

//       /* keep originals for the console trace */
//       const before = [...chart_types];

//       /* mutate the existing const arrays in place */
//       const keepTypes = chart_types.filter(t => !singleSeriesRe.test(t));
//       const keepMappings = chart_type_mappings.filter(m => !singleSeriesRe.test(m.chart_type));

//       chart_types.length = 0;              // clear
//       chart_types.push(...keepTypes);      // refill

//       chart_type_mappings.length = 0;
//       chart_type_mappings.push(...keepMappings);

//       step('PURGE single-series →', { before, after: chart_types });
//     }
//   })();


//   /*────────── tokens & logging ──────────────────────────────────────────*/
//   const totalPromptTokens = queryPrompt + chart_prompt_tokens;
//   const totalResponseTokens = queryCompletion + chart_completion_tokens;

//   try {
//     await logTokens({
//       adminId,
//       dashboardId,
//       assetId,
//       platform,
//       prompt: question,
//       totalPromptTokens,
//       totalResponseTokens
//     });
//   } catch (err) {
//     console.error('Error logging tokens:', err);
//   }

//   /*────────── respond ───────────────────────────────────────────────────*/
//   return res.json({
//     chart_types,
//     chart_type_mappings,
//     elapsedMs: Date.now() - startTime,
//     tokens: { prompt: totalPromptTokens, completion: totalResponseTokens }
//   });
// };




// -------------------- new version of getCharts ---------------------




exports.getCharts = async (req, res) => {
  console.log('▶ START  getCharts');
  const startTime = Date.now();

  /*───────────────────────────── LOGGER ─────────────────────────────*/
  /*───────────────────────────── LOGGER ─────────────────────────────*/
  const step = (() => {
    let counter = 0;                                       // private state
    return (label, payload = null) => {
      const tag = `#${String(++counter).padStart(2, '0')} ${label}`;
      console.log(tag);
      if (payload !== null) {
        console.dir(payload, { depth: 5, maxArrayLength: 20 });
      }
    };
  })();
  /*──────────────────────────────────────────────────────────────────*/

  /*──────────────────────────────────────────────────────────────────*/


  /*────────── payload unpacking ──────────────────────────────────────────*/
  let {
    question,
    dashboardId = null,
    responseData,
    completion_tokens: queryCompletion = 0,
    prompt_tokens: queryPrompt = 0,
    assetId = null,
    platform = null
  } = req.body;
  const adminId = req.body.userDetails.adminId;

  /*────────── 0) validate responseData ───────────────────────────────────*/
  if (
    !responseData ||
    !Array.isArray(responseData.columns) ||
    !Array.isArray(responseData.rows)
  ) {
    return res.status(400).json({
      error:
        'Invalid responseData format. Expected { columns:[{name}], rows:[[...]] }'
    });
  }

  /*────────── asset metadata ─────────────────────────────────────────────*/
  if (dashboardId) {
    try {
      const meta = await getAssetMetadata(dashboardId);
      assetId = meta.assetId;
      platform = meta.platform;
    } catch (err) {
      console.error('getAssetMetadata error:', err);
      return res.status(400).json({ error: err.message });
    }
  } else if (!assetId || !platform) {
    return res.status(400).json({
      error: 'assetId and platform are required when dashboardId is absent.'
    });
  }

  // /*────────── rows → objects ─────────────────────────────────────────────*/
  // const { columns, rows } = responseData;

  // const columnFormats = columns.reduce((m, c) => {
  //   if (c.format) m[c.name] = c.format;
  //   return m;
  // }, {});
  // // const getFmt = col => columnFormats[col];
  // const getFmt = col => columnFormats[col] || '';

  // // const data = rows.map(r =>
  // //   columns.reduce((o, col, i) => ((o[col.name] = r[i]), o), {})
  // // );

  // const data = rows.map(r =>
  //   columns.reduce((o, col, i) => {          // use index, never Object.values()
  //     o[col.name] = r[i];
  //     return o;
  //   }, {})
  // );

  // // const isBlank = v =>
  // //   v === null ||
  // //   v === undefined ||
  // //   v === '' ||
  // //   (typeof v === 'number' && v === 0) ||
  // //   (typeof v === 'string' && v.trim() === '0');

  // const isBlank = v =>
  //   v === null ||
  //   v === undefined ||
  //   (typeof v === 'string' && v.trim() === '');


  // // Keep only columns where at least one row is non-blank
  // const activeCols = columns
  //   .map(c => c.name)
  //   .filter(colName => data.some(r => !isBlank(r[colName])));

  // // If every column is blank, there’s nothing to chart
  // if (!activeCols.length) {
  //   return res.status(400).json({
  //     error: 'All columns are empty / 0; nothing to chart.'
  //   });
  // }


  /*────────── rows → objects ─────────────────────────────────────────────*/
  // Pull raw columns/rows from responseData, then enrich formatting.
  const rawColumns = responseData.columns;
  const rows = responseData.rows;

  // Apply semantic formatting (%, $, number, etc.) using shared helper.
  const columns = applyColumnFormatting(rawColumns);

  // Map column name -> format string (%, $, number, etc.)
  const columnFormats = columns.reduce((m, c) => {
    if (c.format) m[c.name] = c.format;
    return m;
  }, {});

  // Format lookup
  const getFmt = col => columnFormats[col] || '';

  // Object-row projection (index-safe; never Object.values()).
  const data = rows.map(r =>
    columns.reduce((o, col, i) => {
      o[col.name] = r[i];
      return o;
    }, {})
  );

  // Blank detector (treat 0 as data; only true blanks are null/undefined/"")
  const isBlank = v =>
    v === null ||
    v === undefined ||
    (typeof v === 'string' && v.trim() === '');

  // Keep only columns where at least one row is non-blank
  const activeCols = columns
    .map(c => c.name)
    .filter(colName => data.some(r => !isBlank(r[colName])));

  // If every column is blank, there’s nothing to chart
  if (!activeCols.length) {
    return res.status(400).json({
      error: 'All columns are empty / 0; nothing to chart.'
    });
  }

  /*────────── fetch chart catalog + dashboard prompts ────────────────────*/
  const connection =
    connectionProvider.mysqlConnectionStringProvider.getMysqlConnection();
  let chartTypes = [];
  let dashboardData = {};
  try {
    const [rows] = await connection
      .promise()
      .query(
        'SELECT chart_name, chart_category, chart_structure FROM chart_types'
      );
    chartTypes = rows;

    if (dashboardId) {
      const [dashboardRows] = await connection
        .promise()
        .query(
          'SELECT graph_prompt, summary_prompt FROM dashboard_and_asset_info WHERE id = ?',
          [dashboardId]
        );
      dashboardData = dashboardRows[0] || {};
    }
  } finally {
    connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(
      connection
    );
  }

  const {
    graph_prompt: graphPrompt = '',
    summary_prompt: summaryPrompt = ''
  } = dashboardData;

  /*────────── column profiling ───────────────────────────────────────────*/

  const cols = activeCols;

  const uniqSize = c => new Set(data.map(r => r[c]).filter(v => v != null)).size;


  // const LOW_CARD = Math.max(2, Math.ceil(data.length * 0.2));
  // /* ----------  helpers ---------- */
  // const isNumeric = v =>
  //   v !== null &&
  //   v !== '' &&
  //   !Array.isArray(v) &&
  //   (
  //     (typeof v === 'number' && Number.isFinite(v)) ||
  //     // (typeof v === 'string' && /^[+-]?\d+(\.\d+)?$/.test(v.trim()))
  //     (typeof v === 'string' &&
  //       /^[+-]?\d{1,3}(,\d{3})*(\.\d+)?$|^[+-]?\d+(\.\d+)?$/
  //         .test(v.replace(/[$,]/g, '').trim()))

  //   );

  // /* ----------  numeric column list ---------- */
  // const numericCols = cols.filter(c =>
  //   data.every(r => {
  //     const v = r[c];
  //     return v === null || v === '' || isNumeric(v);
  //   })
  // );


  const LOW_CARD = Math.max(2, Math.ceil(data.length * 0.2));

  /* ----------  helpers (NUMERIC + PERCENT SAFE PARSERS) ---------- */
  // Robust parse of numeric-like values: strips $, commas, spaces, %, but does NOT auto-scale %.
  // If you ever want 74% -> 0.74, you can adapt below.
  function parseNumericLike(v) {
    if (v == null || v === '') return NaN;
    if (typeof v === 'number') return Number.isFinite(v) ? v : NaN;
    if (typeof v === 'string') {
      const cleaned = v.replace(/[\s,$%]/g, '').replace(/,/g, '');
      const n = Number(cleaned);
      return Number.isFinite(n) ? n : NaN;
    }
    return NaN;
  }

  const isNumeric = v => Number.isFinite(parseNumericLike(v));

  // Column-level percent detector (uses formatting applied by applyColumnFormatting()).
  const isPercentCol = col => getFmt(col) === '%';

  /* ----------  numeric column list ---------- */
  const numericCols = cols.filter(c =>
    data.every(r => {
      const v = r[c];
      return v === null || v === '' || isNumeric(v);
    })
  );

  /* ----------  robust ID detector ---------- */
  const idNameRe = /\b(id|identifier)\b|(?:^|_)(id|key|no|num|number)s?$/i;
  // const metricHintRe = /total|amount|revenue|sales|margin|cost|price/i;
  const metricHintRe = /total|amount|revenue|sales|margin|cost|price|target/i;
  const isIdLike = c => {
    /* ➊ Explicit keyword in the column name */

    if (metricHintRe.test(c)) return false;   // treat as measure

    /* ➋ High-uniqueness heuristic — BUT **only** if the column is numeric */
    if (!numericCols.includes(c)) return false;


    const uniqRatio = uniqSize(c) / data.length;


    const allInts = data.every(r =>
      r[c] == null || Number.isInteger(+r[c]));   // tolerate numeric strings
    return allInts && uniqRatio >= 0.9;

  };

  const idCols = new Set(cols.filter(isIdLike));

  /* ----------  time / date helpers ---------- */
  const isYearColName = c => /(^|_)year(s)?$/i.test(c) || /\byear\b/i.test(c);
  const isMonthColName = c => /(^|_)month(s)?$/i.test(c) || /\bmonth\b/i.test(c);
  const isQuarterColName = c => /(^|_)qtr|quarter(s)?$/i.test(c);
  const isWeekColName = c => /(^|_)week(s)?$/i.test(c) || /\bweek\b/i.test(c);
  const isDayColName = c => /(^|_)day(s)?$/i.test(c) || /\bday\b/i.test(c);

  const YEAR_MAX_CARDINALITY = 120;
  const isYear = c =>
    numericCols.includes(c) &&
    uniqSize(c) <= YEAR_MAX_CARDINALITY &&
    (isYearColName(c) ||
      data.every(r =>
        Number.isInteger(r[c]) &&
        r[c] >= 1900 &&
        r[c] <= new Date().getFullYear() + 1
      )
    );

  const isMonth = c =>
    numericCols.includes(c) &&
    uniqSize(c) <= 12 &&
    (isMonthColName(c) ||
      data.every(r => Number.isInteger(r[c]) && r[c] >= 1 && r[c] <= 12));

  const isQuarter = c =>
    numericCols.includes(c) &&
    uniqSize(c) <= 4 &&
    (isQuarterColName(c) ||
      data.every(r => Number.isInteger(r[c]) && r[c] >= 1 && r[c] <= 4));

  const isWeek = c =>
    numericCols.includes(c) &&
    isWeekColName(c) &&
    uniqSize(c) <= 53 &&
    data.every(r => Number.isInteger(r[c]) && r[c] >= 1 && r[c] <= 53);

  const isDay = c =>
    numericCols.includes(c) &&
    isDayColName(c) &&
    uniqSize(c) <= 31 &&
    data.every(r => Number.isInteger(r[c]) && r[c] >= 1 && r[c] <= 31);

  const isTemporal = c =>
    isYear(c) || isQuarter(c) || isMonth(c) || isWeek(c) || isDay(c) ||
    dateCols.includes(c);


  const isTimeNumeric = c => isYear(c) || isMonth(c) || isQuarter(c) || isWeek(c) || isDay(c);

  /* ----------  string & date columns ---------- */
  const dateCols = cols
    .filter(c =>
      data.some(
        r =>
          r[c] instanceof Date ||
          (typeof r[c] === 'string' && !isNaN(Date.parse(r[c])))
      )
    )
    .concat(numericCols.filter(isTimeNumeric));

  const stringCols = cols.filter(c =>
    data.some(r => typeof r[c] === 'string' && r[c] !== null)
  );

  /* ----------  measure & dimension selection ---------- */
  const measureRe = /total|sum|amount|quantity|qty|sales|revenue|profit|cost|price|target|count$/i;

  // /* numeric measures, but NOT IDs or time-numeric */
  // let measureCols = numericCols.filter(
  //   c => !idCols.has(c) &&
  //     !isTimeNumeric(c) &&
  //     !/_?year(_|$)/i.test(c) &&
  //     uniqSize(c) > LOW_CARD
  // );
  /* numeric measures, but NOT IDs or time-numeric */
  let measureCols = numericCols.filter(
    c => !idCols.has(c) &&
      !isTimeNumeric(c) &&
      !/_?year(_|$)/i.test(c)
  );
  if (!measureCols.length)
    measureCols = numericCols.filter(c => !idCols.has(c) && !isTimeNumeric(c));
  if (!measureCols.length)
    measureCols = numericCols.filter(c => !idCols.has(c));

  /* prefer profit / margin style first */
  const profitRe = /margin|profit|net/i;
  measureCols.sort((a, b) => profitRe.test(b) - profitRe.test(a));
  const bestValueColumn = measureCols[0] || cols[0];

  /* dimensions: strings or dates, excluding ID columns */
  /* ----------  dimension selection  ---------- */
  const dimRe = /name|category|city|state|region|country|segment|date|year|month|quarter|day|rep/i;


  // 1️⃣  start with pure string columns (NO date cols, NO IDs)
  let dimensionCols = stringCols
    .filter(c => !idCols.has(c) && !dateCols.includes(c) && dimRe.test(c));

  /* 🟢  NEW: remove duplicates */
  dimensionCols = [...new Set(dimensionCols)];

  // 2️⃣  require at least 2 distinct values
  dimensionCols = dimensionCols.filter(c => uniqSize(c) > 1);



  // 3️⃣  if still empty, try *any* other string dimension (still >1 distinct)
  if (!dimensionCols.length)
    dimensionCols = stringCols.filter(
      c => !idCols.has(c) && !dateCols.includes(c) && uniqSize(c) > 1);

  // 4️⃣  **NEW priority** – fall back to DATE / TIME columns  
  //     (e.g. MONTH, YEAR) before we ever consider numeric quasi-dims.
  if (!dimensionCols.length && dateCols.length)
    dimensionCols = dateCols.filter(c => uniqSize(c) > 1);

  // 5️⃣  last-chance: numeric quasi-dims that aren’t IDs / time and vary
  if (!dimensionCols.length && numericCols.length)
    dimensionCols = numericCols.filter(
      c => !idCols.has(c) && !isTimeNumeric(c) && uniqSize(c) > 1);

  /*───────────────────────────────────────────────────────────────*
*  >>>  Ensure classic Month × Year payloads have TWO dims  <<< *
*───────────────────────────────────────────────────────────────*/
  const yearDim = cols.find(c => isYear(c));
  if (yearDim && !dimensionCols.includes(yearDim) && uniqSize(yearDim) > 1) {
    dimensionCols.push(yearDim);          // now ['MONTH_NAME', 'YEAR']
  }


  /* complexity + magnitude profile */
  let MANY_CATS = 15;
  let MANY_METRIC = 3;

  const prefDims = dimensionCols.filter(c => uniqSize(c) <= MANY_CATS);

  // helper → dimension with *smallest* cardinality
  const smallestDim = dimensionCols.reduce((best, c) =>
    best == null || uniqSize(c) < uniqSize(best) ? c : best, null);

  /*───────────────────────────────────────────────────────────────────────────*
  *    UNIVERSAL HELPERS  (place immediately above the “for … of” loop)      *
  *───────────────────────────────────────────────────────────────────────────*/
  const MAX_BARS = 40;                     // global trim limit

  // 1️⃣ Pick the dimension with the fewest unique values (> 1)
  //    if *all* dimensions exceed MANY_CATS.
  const pickBestCategory = () => {
    const candidate = dimensionCols
      .filter(c => uniqSize(c) > 1)
      .sort((a, b) => uniqSize(a) - uniqSize(b))[0];
    return candidate || cols.find(c => !idCols.has(c)) || cols[0];
  };

  // Replace the old heuristic
  // const bestCategoryColumn = prefDims[0] || pickBestCategory();

  // Replace the old heuristic
  // let bestCategoryColumn = prefDims[0] || pickBestCategory();

  //   Guard against accidentally picking a metric column
  let bestCategoryColumn = prefDims.find(c => !measureCols.includes(c))
    || pickBestCategory();

  // Look across *all* columns, not just the current dim list
  const oneToOneTime = cols.find(
    c => isTemporal(c) && uniqSize(c) === data.length   // one unique value per row
  );
  if (oneToOneTime) bestCategoryColumn = oneToOneTime;

  /* make sure the promoted column is present at the front of dimensionCols */
  if (oneToOneTime && !dimensionCols.includes(oneToOneTime)) {
    dimensionCols.unshift(oneToOneTime);
  }



  step('PROFILE',
    { activeCols, measureCols, dimensionCols, bestValueColumn, bestCategoryColumn });



  // 2️⃣ Trim long tails and roll them into an “Other” bucket
  const trimAgg = (agg, limit = MAX_BARS) => {
    if (agg.categories.length <= limit) return agg;
    const zipped = agg.categories.map((c, i) => ({ cat: c, val: agg.values[i] }))
      .sort((a, b) => b.val - a.val);
    const top = zipped.slice(0, limit);
    const otherVal = zipped.slice(limit).reduce((s, o) => s + o.val, 0);
    return {
      categories: top.map(o => o.cat).concat('Other'),
      values: top.map(o => o.val).concat(otherVal)
    };
  };

  // 3️⃣  For grouped / multi-axis charts → get only the TOP-N categories first
  const topCategories = (catCol, limit = MAX_BARS) => {
    // const totals = {};
    const totals = new Map();
    data.forEach(r => {
      const k = r[catCol];
      totals.set(k, (totals.get(k) || 0) + safeNumber(r[bestValueColumn]));
    });
    return [...totals.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, limit)
      .map(([k]) => k);
  };

  // return top N categories for a chosen dim *using a chosen metric*
  // const topNCategoriesByMetric = (catCol, metricCol, limit = MAX_BARS) => {
  //   const totals = {};
  //   data.forEach(r => {
  //     const k = r[catCol];
  //     totals[k] = (totals[k] || 0) + safeNumber(r[metricCol]);
  //   });
  //   return Object.entries(totals)
  //     .sort((a, b) => b[1] - a[1])
  //     .slice(0, limit)
  //     .map(([k]) => k);
  // };

  const topNCategoriesByMetric = (catCol, metricCol, limit = MAX_BARS) => {
    const totals = new Map();                 // ← keep original type
    data.forEach(r => {
      const k = r[catCol];
      totals.set(k, (totals.get(k) || 0) + safeNumber(r[metricCol]));
    });
    return [...totals.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, limit)
      .map(([k]) => k);                      // k keeps its original type
  };

  /*───────────────────────────────────────────────────────────────────────────*/



  const secondaryDimensions = dimensionCols.filter(c => c !== bestCategoryColumn);
  const secondaryMeasures = numericCols.filter(
    c => c !== bestValueColumn && !isTimeNumeric(c) && !idCols.has(c)
  );



  const needsComplex =
    dimensionCols.some(c => uniqSize(c) > MANY_CATS) ||
    numericCols.filter(c => !isTimeNumeric(c)).length > MANY_METRIC;
  const complexityHint = needsComplex ? 'complex' : 'simple';

  const metricCols = numericCols.filter(c => !isTimeNumeric(c));
  const magnitudeProfile = metricCols.reduce((out, col) => {
    // const vals = data.map(r => +r[col]).filter(Number.isFinite);
    const vals = data.map(r => (isNumeric(r[col]) ? +r[col] : NaN)).filter(Number.isFinite);
    const max = Math.max(...vals, 0);
    const min = Math.min(...vals, 0);
    out[col] = {
      digits_max: String(Math.floor(Math.abs(max))).length,
      digits_min: String(Math.floor(Math.abs(min))).length,
      // order_span: Math.log10(max || 1) -
      //   Math.log10(Math.max(Math.abs(min) || 1, 1))

      order_span: Math.log10(Math.max(Math.abs(max), 1e-6)) -
        Math.log10(Math.max(Math.abs(min), 1e-6))
    };
    return out;
  }, {});





  /* ----- full-data JSON block for prompt ----------------------------------- */
  // Limit the data sent to the LLM. If >1000 rows, truncate (keep first 1000) and log.
  let llmRows = rows;
  if (rows.length > 1000) {
    console.warn(
      'rows exceed more then 1000 rows; truncating to 1000 for LLM prompt.',
      { actualRowCount: rows.length }
    );
    llmRows = rows.slice(0, 1000);
  }
  const fullDatasetJson = JSON.stringify({
    columns,   // keeps name, format, precision
    rows: llmRows
  });

  /*────────── Llama call – chart type shortlist ─────────────────────────*/


  /* ───── build prompt for Llama (chart selector) ─────────────────────── */

  const chartListBlock = chartTypes
    .map(t => `• ${t.chart_name} — ${t.chart_structure}`)
    .join('\n');

  const chartSelectionPrompt = `
You are the **Chart-Picker** for an analytics dashboard.

<business_question>
${question}
</business_question>

<context>
complexity        = "${complexityHint}"
measure_count     = ${measureCols.length}
magnitude_profile = ${JSON.stringify(magnitudeProfile, null, 2)}
</context>

<dataset_full>
${fullDatasetJson}            <!-- every column & row -->
</dataset_full>

<available_chart_types>
${chartListBlock}
</available_chart_types>

<selection_rules>
1. Inspect every column and every row inside <dataset_full>.
2. Internally consider up to **three** chart types that best visualise that data.
3. Reject any chart that plots two numeric series on the same axis if their
   "order_span" differs by 3 + digits.
4. If measure_count = 1 → prefer single-series charts (Column, Bar, Line, Pie).
5. If measure_count ≥ 2 → prefer comparative charts (Grouped Bar, Mixed, Multi-Axis).
6. Only use chart names that appear **verbatim** in <available_chart_types>.
7. A “Grouped Bar” chart is OK with time columns **as long as**
  the matrix is not huge (>150 bars) or mostly empty.
8. Output exactly: {"charts":["<best_chart>", "<second_best>", "<third_best>"]}
9. If the dataset has ≥2 numeric measures:
   – Prefer “Grouped Bar” unless the largest measure is >50 % higher than the smallest,
     in which case prefer “Multi Axis Bar Bar” OR "Mixed Chart".
   – Do not suggest single-series charts.

Think silently; reveal only the JSON.
`;


  // const chartsResp = await callLlama4Scout(chartSelectionPrompt);

  let chartsResp;
  try {
    step('LLAMA prompt bytes', chartSelectionPrompt.length);
    chartsResp = await callLlama4Scout(chartSelectionPrompt);
    step('LLAMA raw response', chartsResp);

  } catch (e) {
    console.error('Llama selection failed →', e);
    chartsResp = {};                               // empty stub
  }




  // const parsedCharts = extractFirstJson(chartsResp, 'charts');
  const parsedCharts = extractFirstJson(
    typeof chartsResp === 'string' ? { generation: chartsResp } : chartsResp,
    'charts'
  );
  const validChartNames = chartTypes.map(t => t.chart_name);

  // helper: squash whitespace & lowercase
  const norm = s => s.replace(/\s+/g, ' ').trim().toLowerCase();


  const normalisedValid = new Map(          // db-name → canonical-name
    validChartNames.map(n => [norm(n), n])
  );

  /*────────── DEBUG: trace LLM thinking ──────────*/
  console.log('\n—— Llama-Chart-Picker RAW ——');
  console.log(typeof chartsResp === 'string'
    ? chartsResp
    : chartsResp.generation || chartsResp);

  console.log('\n—— Parsed chart list ——');
  console.log(parsedCharts?.charts || []);

  console.log('Measures :', measureCols);
  console.log('Dimensions:', dimensionCols, '\n');
  /*───────────────────────────────────────────────*/


  let aiChoices = (parsedCharts?.charts || [])
    .map(norm)

    .map(n => normalisedValid.get(n)            // exact match
      ?? normalisedValid.get(n.replace(/ chart$/, ''))) // tolerates missing word
    .slice(0, 4);


  step('LLAMA normalised choices', aiChoices);


  const chart_prompt_tokens = Number(chartsResp?.prompt_token_count || 0);
  const chart_completion_tokens = Number(chartsResp?.generation_token_count || 0);


  /* --------------------------------------------------------------- */
  /*  QUICK unique-count helpers used by the “overcrowded” heuristic */
  /* --------------------------------------------------------------- */
  const uniqCount = col =>
    col ? new Set(data.map(r => r[col])).size : 0;

  /*   Pick the first dimension as “category”, the second (if any)
       as “group” – exactly how a grouped-bar would use them.        */
  const catCol = dimensionCols[0];
  const groupCol = dimensionCols[1] ?? null;

  const numCategories = uniqCount(catCol);             // e.g.  24 products
  const numGroups = uniqCount(groupCol) || 1;       // e.g.  50 states

  // const safeNumber = v => (isNumeric(v) ? Number(v) : 0);

  const safeNumber = v => {
    const n = parseNumericLike(v);
    return Number.isFinite(n) ? n : 0;
  };

  const multiDims = dimensionCols.length >= 2;

  /* -------------------------------------------------------------- *
  *  Estimate how many cat × grp cells actually carry a value
  * -------------------------------------------------------------- */
  function matrixCoverage(catCol, grpCol, metricCol) {
    if (!grpCol) return 1;                 // single-series → not sparse
    const seen = new Set();             // unique cat|grp combos
    let nonZero = 0;

    data.forEach(r => {
      const cat = r[catCol];
      const grp = r[grpCol];
      if (cat == null || grp == null) return;
      seen.add(`${cat}|${grp}`);
      if (safeNumber(r[metricCol]) !== 0) nonZero++;
    });

    const total = seen.size || 1;
    return nonZero / total;                // 1 = dense, 0 = empty
  }
  const coverage = matrixCoverage(catCol, groupCol, bestValueColumn);
  const isSparse = coverage < 0.4;         // tweak threshold as you like



  /*──── deterministic filters & fallbacks (same as original) ────────────*/
  const SINGLE_SERIES_CHARTS = new Set([
    'Vertical Column Chart',
    'Horizontal Bar Chart',
    'Basic Line Chart',
    'Pie Chart'
  ]);
  const MULTI_SERIES_CHARTS = new Set([
    'Vertical Grouped Bar Chart',
    'Multi Axis Bar Chart',
    'Mixed Chart',
    'Horizontal Grouped Bar Chart'
  ]);

  /* ─── “crowded chart” heuristics ──────────────────────────────── */
  /*   Ncats × Ngroups > 150  OR  Ncats > 25  OR  Ngroups > 12      */
  function isOvercrowded(nCats, nGroups) {
    return nCats * nGroups > 150 || nCats > 25 || nGroups > 12;
  }




  /* 1️⃣  First, drop charts that don’t match the number-of-measures rule */
  if (measureCols.length === 1) {
    const hasTwoDims = dimensionCols.length >= 2;
    aiChoices = aiChoices.filter(c =>
      SINGLE_SERIES_CHARTS.has(c) ||
      (hasTwoDims && /Grouped Bar Chart/i.test(c))      // allow grouped bars only if we truly have 2 dims
    );
  } else {
    aiChoices = aiChoices.filter(c => MULTI_SERIES_CHARTS.has(c));

    // /* NEW: drop grouped-bar if the payload is huge */
    // if (isOvercrowded(numCategories, numGroups)) {
    //   aiChoices = aiChoices.filter(c => !/Grouped Bar Chart/i.test(c));
    //   // guarantee we still have something
    //   if (!aiChoices.length) aiChoices = ['Mixed Chart', 'Multi Axis Bar Chart'];
    // }

    //     /* NEW — drop grouped-bar if the matrix is too sparse */
    // if (isSparse) {
    //   aiChoices = aiChoices.filter(c => !/Grouped Bar Chart/i.test(c));
    //   if (!aiChoices.length) aiChoices = ['Mixed Chart', 'Multi Axis Bar Chart'];
    // }
  }

  /* --------------------------------------------------------------- *
  *   UNIVERSAL “too-much / too-sparse” guard – applies to BOTH    *
  *   single-measure and multi-measure paths above.                *
  * --------------------------------------------------------------- */
  if (isOvercrowded(numCategories, numGroups) || isSparse) {
    aiChoices = aiChoices.filter(c => !/Grouped Bar Chart/i.test(c));
    if (!aiChoices.length) aiChoices = ['Mixed Chart', 'Multi Axis Bar Chart'];
  }



  // step('POST measure-rule filter', aiChoices);


  // /* 2️⃣  Don’t keep simple Column / Bar when a Grouped Bar is present */
  // if (aiChoices.some(c => /Grouped Bar Chart/i.test(c))) {
  //   aiChoices = aiChoices.filter(
  //     c => !/^(Vertical Column Chart|Horizontal Bar Chart)$/i.test(c)
  //   );
  // }

  // step('POST grouped-bar de-dupe', aiChoices);

  /*─────────────────────────────────────────────────────────────*
 *  MEASURE-COUNT CHART GATE (v2)                              *
 *                                                             *
 *  Rules                                                     *
 *  ────────────────────────────────────────────────────────── *
 *  • ≥2 measures, similar scale   → keep / inject Grouped Bar *
 *  • ≥2 measures, wide scale gap  → keep / inject Multi Axis  *
 *  • In either ≥2 case            → purge ALL single-series   *
 *  • 1  measure                   → retain original logic     *
 *─────────────────────────────────────────────────────────────*/

  step('POST measure-count gate (v2)', aiChoices);

  const maxVal = col => Math.max(...data.map(r => isNumeric(r[col]) ? r[col] : NaN).filter(Number.isFinite), 0);
  // *** NEW *** wider-than-50-percent test
  const isWideGap = (cols, threshold = 0.50) => {
    const vals = cols.map(maxVal);
    const hi = Math.max(...vals);
    const lo = Math.min(...vals) || 1;            // avoid /0
    return (hi - lo) / hi > threshold;
  };


  if (measureCols.length >= 2) {
    const wideGap = isWideGap(measureCols);   // true → scales very different

    /* ❶ Purge single-series chart types outright */
    aiChoices = aiChoices.filter(c =>
      !/^(Vertical Column Chart|Horizontal Bar Chart|Basic Line Chart|Pie Chart)$/i.test(c)
    );

    /* ❷ Decide which multi-series family to promote */
    if (wideGap) {
      /* Big scale mismatch → prefer Multi-Axis Bar Chart */
      aiChoices = aiChoices.filter(c => !/Grouped Bar Chart/i.test(c));
      if (!aiChoices.includes('Multi Axis Bar Chart')) {
        aiChoices.unshift('Multi Axis Bar Chart');
      }
    } else {
      /* Scales are close → prefer Grouped Bar Chart (vertical flavour) */
      aiChoices = aiChoices.filter(c => !/Multi Axis Bar Chart/i.test(c));
      if (!aiChoices.some(c => /Grouped Bar Chart/i.test(c))) {
        aiChoices.unshift('Vertical Grouped Bar Chart');
      }
    }
  } else {
    /* measureCols.length === 1  → keep whatever single-series logic
       you already had in later heuristics. */
  }



  step('POST measure-count gate DONE', aiChoices);


  // ★ FIX: is there a *real* grouping dimension?
  function hasMultiGroupCandidate(dimCols, data) {
    if (!dimCols || dimCols.length < 2) return false;
    const [catCol, grpCol] = dimCols;
    const map = new Map();
    for (const r of data) {
      const c = r[catCol];
      const g = r[grpCol];
      if (c == null || g == null) continue;
      if (!map.has(c)) map.set(c, new Set());
      map.get(c).add(g);
    }
    // true only if at least one category links to >1 group
    return [...map.values()].some(set => set.size > 1);
  }


  /* Wide-row override detection ------------------------------------------------ */
  const isSingleRow = data.length === 1;
  // If no usable dimensions & single row w/ ≥2 measures, we want Multi Axis, not Mixed.
  const noDims = !dimensionCols.length || dimensionCols.every(c => uniqSize(c) <= 1);

  let forceWideRowMultiAxis = false;
  if (isSingleRow && measureCols.length >= 2 && noDims) {
    forceWideRowMultiAxis = true;
    step('WIDE-ROW MULTI-MEASURE detected → will prefer Multi Axis Bar Chart.');
  }



  /* 3️⃣  Heuristic “special push” of Multi-Axis / Mixed / Grouped (CLEANED)  */
  /* -----------------------------------------------------------------------  */
  /* 3️⃣  Heuristic “special push” of Multi-Axis / Mixed / Grouped (CLEANED)  */
  /* -----------------------------------------------------------------------  */
  const digitLen = n => String(Math.floor(Math.abs(n))).length;
  const digits = c => {
    const cached = magnitudeProfile[c]?.digits_max;
    if (cached != null) return cached;
    const vals = data.map(r => parseNumericLike(r[c])).filter(Number.isFinite);
    const max = Math.max(...vals, 0);
    return digitLen(max);
  };

  // Percent if column format says so (applyColumnFormatting already tagged).
  const isPercent = c => isPercentCol(c);

  // Relative scale closeness helper (currently unused but retained for tuning).
  const isCloseScale = (a, b, t = 0.30) => {
    const av = maxVal(a);
    const bv = maxVal(b);
    const hi = Math.max(av, bv);
    const lo = Math.min(av, bv) || 1;
    return (hi - lo) / hi <= t;
  };

  // Decide whether to push MultiAxis / Mixed based on measure count & scale.
  // Decide whether to push MultiAxis / Mixed based on measure count & scale,
  // BUT override when we detect the wide-row single-row case.
  let preferMultiAxis = false, preferMixed = false;
  if (forceWideRowMultiAxis) {
    preferMultiAxis = true;
  } else if (measureCols.length >= 3) {
    preferMultiAxis = true;
  } else if (measureCols.length === 2) {
    const [m0, m1] = measureCols;
    const gap = Math.abs(digits(m0) - digits(m1));
    if (isPercent(m0) || isPercent(m1)) {
      preferMixed = true;
    } else if (gap >= 3) {
      preferMultiAxis = true;
    }
  }


  /* ★ FIX: Multi-group candidate helper (correct signature) */
  function hasMultiGroupCandidate(catCol, candidateGroupCols, rows) {
    if (!candidateGroupCols || !candidateGroupCols.length) return false;
    for (const grpCol of candidateGroupCols) {
      const map = new Map();
      for (const r of rows) {
        const c = r[catCol];
        const g = r[grpCol];
        if (c == null || g == null) continue;
        if (!map.has(c)) map.set(c, new Set());
        map.get(c).add(g);
        if (map.get(c).size > 1) return true;      // found a cat with >1 group
      }
    }
    return false;
  }

  /* -------------------- CLEAN DECISION TREE -------------------- */
  (function heuristicPush() {
    const canAddGrouped = !isOvercrowded(numCategories, numGroups) && !isSparse;
    const hasGroup = hasMultiGroupCandidate(bestCategoryColumn, secondaryDimensions, data);

    if (preferMixed) {
      if (!aiChoices.includes('Mixed Chart')) aiChoices.unshift('Mixed Chart');
    } else if (preferMultiAxis) {
      if (!aiChoices.includes('Multi Axis Bar Chart')) aiChoices.unshift('Multi Axis Bar Chart');
    } else {
      if (measureCols.length >= 2) {
        // Multiple measures, scales reasonably similar.
        if (multiDims && canAddGrouped && hasGroup) {
          if (!aiChoices.includes('Vertical Grouped Bar Chart')) {
            aiChoices.unshift('Vertical Grouped Bar Chart');
          }
        } else {
          // Fallback multi-measure visual.
          if (!aiChoices.includes('Mixed Chart')) aiChoices.unshift('Mixed Chart');
        }
      } else {
        // Single measure
        if (multiDims && canAddGrouped && hasGroup) {
          if (!aiChoices.includes('Vertical Grouped Bar Chart')) {
            aiChoices.unshift('Vertical Grouped Bar Chart');
          }
        } else {
          if (!aiChoices.includes('Vertical Column Chart')) {
            aiChoices.unshift('Vertical Column Chart');
          }
        }
      }
    }

    step('POST heuristic push', aiChoices);
  })();


  /* ------------------------------------------------------------------ */
  /* 4️⃣  FINAL SAFETY-NET                                              */
  /*    – if all the pruning above killed the list,                     */
  /*      inject sensible defaults **and remember that we did**.        */
  /* ------------------------------------------------------------------ */
  let fallbackUsed = false;
  if (!aiChoices.length) {
    aiChoices = measureCols.length === 1
      ? ['Vertical Column Chart', 'Horizontal Bar Chart']          // 1 measure
      : ['Mixed Chart', 'Multi Axis Bar Chart'];                   // ≥2 measures
    step('FALLBACK injected', aiChoices)
    fallbackUsed = true;
  }

  /* 5️⃣  If a fallback was injected, never add Grouped charts          */
  /*     (they cause the “all-zeros” matrix you’ve seen).              */
  if (fallbackUsed) {
    aiChoices = aiChoices.filter(c => !/Grouped Bar Chart/i.test(c));
  }

  /* 6️⃣  Build the normalised set that drives the mapping loop */
  // const aiChoiceSet = new Set(aiChoices.map(norm));
  /*────────── mapping helpers ───────────────────────────────────────────*/


  const aiChoiceSet = new Set(aiChoices.map(norm));
  /*────────── mapping helpers ───────────────────────────────────────────*/




  // const countLikeRe = /(^|_)row_?count$|_cnt$/i;
  // const priceLikeRe = /price|unit.*price|rate|percent(age)?|cost/i;

  // const aggregateByCategory = (
  //   catCol,
  //   valCol,
  //   useAvg = false,
  //   useCount = false
  // ) => {
  //   const sum = {}, cnt = {};
  //   data.forEach(r => {
  //     const k = r[catCol];
  //     if (k == null) return;
  //     if (useCount) sum[k] = (sum[k] || 0) + 1;
  //     else sum[k] = (sum[k] || 0) + safeNumber(r[valCol]);
  //     cnt[k] = (cnt[k] || 0) + 1;
  //   });
  //   return {
  //     categories: Object.keys(sum),
  //     values: Object.keys(sum).map(k => (useAvg ? sum[k] / cnt[k] : sum[k]))
  //   };
  // };

  const countLikeRe = /(^|_)row_?count$|_cnt$/i;
  const priceLikeRe = /price|unit.*price|rate|percent(age)?|cost/i;

  /**
 * Aggregate by category.
 *
 * Modes:
 *   • count mode (useCount=true) counts rows per category.
 *   • avg mode (useAvg=true) averages numeric values per category.
 *   • percent columns (detected via formatting) ALWAYS average, overriding useCount.
 *   • else sum.
 */
  const aggregateByCategory = (
    catCol,
    valCol,
    useAvg = false,
    useCount = false
  ) => {
    const sum = Object.create(null);
    const cnt = Object.create(null);

    const autoPct = isPercentCol(valCol);

    data.forEach(r => {
      const k = r[catCol];
      if (k == null) return;

      if (autoPct) {
        // Always average percent columns.
        sum[k] = (sum[k] || 0) + safeNumber(r[valCol]);
        cnt[k] = (cnt[k] || 0) + 1;
      } else if (useCount) {
        sum[k] = (sum[k] || 0) + 1;
        cnt[k] = (cnt[k] || 0) + 1;
      } else if (useAvg) {
        sum[k] = (sum[k] || 0) + safeNumber(r[valCol]);
        cnt[k] = (cnt[k] || 0) + 1;
      } else {
        sum[k] = (sum[k] || 0) + safeNumber(r[valCol]);
        cnt[k] = (cnt[k] || 0) + 1;
      }
    });

    const doAvg = autoPct || useAvg;
    const categories = Object.keys(sum);
    const values = categories.map(k => (doAvg ? sum[k] / cnt[k] : sum[k]));
    return { categories, values };
  };


  const getUnique = col =>
    [...new Set(data.map(r => r[col]).filter(v => v != null))].sort();

  const parseStruct = s => {
    try { return typeof s === 'string' ? JSON.parse(s) : s; }
    catch { return {}; }
  };

  /*────────── build chart mappings ───────────────────────────────────────*/
  const chart_types = [];
  const chart_type_mappings = [];
  const chart_types_seen = new Set();   // NEW


  /*───────────────────────────────────────────────────────────────────────────*
   *                BUILD CHART-TYPE MAPPINGS  (unchanged header)             *
   *───────────────────────────────────────────────────────────────────────────*/


  for (const cTypeObj of chartTypes) {

    // step('MAPPING 👉', cTypeObj.chart_name);
    // if (!aiChoiceSet.has(norm(cTypeObj.chart_name))) continue;


    // const chartName = cTypeObj.chart_name;
    // const chartStructure = parseStruct(cTypeObj.chart_structure);

    // step('SKIPPED – no data', chartName);


    /* ❶ ———————— chart under evaluation ———————— */
    const chartName = cTypeObj.chart_name;
    if (!aiChoiceSet.has(norm(chartName))) {
      step('SKIPPED - not in aiChoices', chartName);
      continue;
    }
    step('MAPPING 👉', chartName);


    const chartStructure = parseStruct(cTypeObj.chart_structure);

    if (!['value', 'category'].includes(chartStructure.xAxis) ||
      !['value', 'category'].includes(chartStructure.yAxis)) {
      chartStructure.xAxis = 'category';
      chartStructure.yAxis = 'value';
    }

    const mapping = {};

    // /* ▸ Horizontal Bar Chart */
    // if (/Horizontal Bar Chart/i.test(chartName)) {
    //   const catKey =
    //     chartStructure.yAxis === 'category' ? bestCategoryColumn : bestValueColumn;
    //   const valKey =
    //     chartStructure.xAxis === 'value' ? bestValueColumn : bestCategoryColumn;

    //   const agg = trimAgg(
    //     aggregateByCategory(
    //       catKey, valKey,
    //       priceLikeRe.test(valKey),
    //       countLikeRe.test(valKey)
    //     )
    //   );

    //   // if (!agg.categories.length) continue;

    //   if (!agg.categories.length) {
    //     step('SKIPPED - no data', chartName);
    //     continue;
    //   }

    //   Object.assign(mapping, {
    //     xAxis: valKey,
    //     yAxis: catKey,
    //     xValues: agg.values,
    //     yValues: agg.categories,
    //     valueFormat: getFmt(valKey)
    //   });
    // }

    // /* ▸ Vertical Column Chart */
    // else if (/Vertical Column Chart/i.test(chartName)) {
    //   const catKey =
    //     chartStructure.xAxis === 'category' ? bestCategoryColumn : bestValueColumn;
    //   const valKey =
    //     chartStructure.yAxis === 'value' ? bestValueColumn : bestCategoryColumn;

    //   const agg = trimAgg(
    //     aggregateByCategory(catKey, valKey, priceLikeRe.test(valKey), false)
    //   );

    //   if (!agg.categories.length) {
    //     step('SKIPPED - no data', chartName);
    //     continue;
    //   }

    //   Object.assign(mapping, {
    //     xAxis: catKey,
    //     yAxis: valKey,
    //     xValues: agg.categories,
    //     yValues: agg.values,
    //     valueFormat: getFmt(valKey)
    //   });
    // }

    /* ▸ Horizontal Bar Chart
   -------------------------------------------------------------- */
    if (/Horizontal Bar Chart/i.test(chartName)) {
      const catKey =
        chartStructure.yAxis === 'category' ? bestCategoryColumn : bestValueColumn;
      const valKey =
        chartStructure.xAxis === 'value' ? bestValueColumn : bestCategoryColumn;

      /* NEW — one category per row? then plot raw rows */
      if (uniqSize(catKey) === data.length) {
        // sort bars largest-first
        const sorted = data
          .slice()
          .sort((a, b) => safeNumber(b[valKey]) - safeNumber(a[valKey]));

        Object.assign(mapping, {
          xAxis: valKey,
          yAxis: catKey,
          xValues: sorted.map(r => safeNumber(r[valKey])),
          yValues: sorted.map(r => r[catKey]),
          valueFormat: getFmt(valKey)
        });
      } else {
        /* original aggregated path */
        const agg = trimAgg(
          aggregateByCategory(
            catKey,
            valKey,
            priceLikeRe.test(valKey),
            countLikeRe.test(valKey)
          )
        );
        if (!agg.categories.length) {
          step('SKIPPED - no data', chartName);
          continue;
        }
        Object.assign(mapping, {
          xAxis: valKey,
          yAxis: catKey,
          xValues: agg.values,
          yValues: agg.categories,
          valueFormat: getFmt(valKey)
        });
      }
    }

    /* ▸ Vertical Column Chart
       -------------------------------------------------------------- */
    else if (/Vertical Column Chart/i.test(chartName)) {
      const catKey =
        chartStructure.xAxis === 'category' ? bestCategoryColumn : bestValueColumn;
      const valKey =
        chartStructure.yAxis === 'value' ? bestValueColumn : bestCategoryColumn;

      if (uniqSize(catKey) === data.length) {
        /* one row per category → plot rows directly, keep temporal order */
        const sorted = data
          .slice()
          .sort((a, b) => (+a[catKey]) - (+b[catKey]));

        Object.assign(mapping, {
          xAxis: catKey,
          yAxis: valKey,
          xValues: sorted.map(r => r[catKey]),
          yValues: sorted.map(r => safeNumber(r[valKey])),
          valueFormat: getFmt(valKey)
        });
      } else {
        /* aggregated path (unchanged) */
        const agg = trimAgg(
          aggregateByCategory(catKey, valKey,
            priceLikeRe.test(valKey), countLikeRe.test(valKey))
        );
        if (!agg.categories.length) {
          step('SKIPPED - no data', chartName);
          continue;
        }
        Object.assign(mapping, {
          xAxis: catKey,
          yAxis: valKey,
          xValues: agg.categories,
          yValues: agg.values,
          valueFormat: getFmt(valKey)
        });
      }
    }

    /* ▸ Basic Line Chart
       -------------------------------------------------------------- */
    else if (/Basic Line Chart/i.test(chartName)) {
      if (uniqSize(bestCategoryColumn) === data.length) {
        /* direct plot */
        const sorted = data
          .slice()
          .sort((a, b) => {
            const da = new Date(a[bestCategoryColumn]),
              db = new Date(b[bestCategoryColumn]);
            return !isNaN(da) && !isNaN(db)
              ? da - db
              : String(a[bestCategoryColumn]).localeCompare(String(b[bestCategoryColumn]));
          });

        Object.assign(mapping, {
          xAxis: bestCategoryColumn,
          yAxis: bestValueColumn,
          xValues: sorted.map(r => r[bestCategoryColumn]),
          yValues: sorted.map(r => safeNumber(r[bestValueColumn])),
          valueFormat: getFmt(bestValueColumn)
        });
      } else {
        /* aggregate-then-sort (previous logic) */
        const agg = trimAgg(aggregateByCategory(bestCategoryColumn, bestValueColumn));
        if (!agg.categories.length) {
          step('SKIPPED - no data', chartName);
          continue;
        }
        const sorted = agg.categories
          .map((c, i) => ({ c, v: agg.values[i] }))
          .sort((a, b) => {
            const da = new Date(a.c), db = new Date(b.c);
            return !isNaN(da) && !isNaN(db)
              ? da - db
              : String(a.c).localeCompare(String(b.c));
          });

        Object.assign(mapping, {
          xAxis: bestCategoryColumn,
          yAxis: bestValueColumn,
          xValues: sorted.map(o => o.c),
          yValues: sorted.map(o => o.v),
          valueFormat: getFmt(bestValueColumn)
        });
      }
    }

    /* ▸ Pie Chart
       -------------------------------------------------------------- */
    else if (/Pie Chart/i.test(chartName)) {
      if (uniqSize(bestCategoryColumn) === data.length) {
        /* direct rows */
        mapping.data = data.map(r => ({
          name: r[bestCategoryColumn],
          value: safeNumber(r[bestValueColumn])
        })).sort((a, b) => b.value - a.value);
      } else {
        const agg = trimAgg(aggregateByCategory(bestCategoryColumn, bestValueColumn));
        if (!agg.categories.length) {
          step('SKIPPED - no data', chartName);
          continue;
        }
        mapping.data = agg.categories
          .map((n, i) => ({ name: n, value: agg.values[i] }))
          .sort((a, b) => b.value - a.value);
      }
      mapping.valueFormat = getFmt(bestValueColumn);
    }



    /* ▸ Horizontal Grouped Bar Chart
   -------------------------------------------------------------- */
    else if (/Horizontal Grouped Bar Chart/i.test(chartName)) {

      step('BUILD >> H-GroupedBar', { dims: secondaryDimensions });

      /* ❶  pick a NON-temporal grouping dimension (series) */
      // Prefer non-temporal string dims, but fall back to temporal (e.g. YEAR)
      let groupingDim = secondaryDimensions.find(
        c => !isTemporal(c) && stringCols.includes(c)
      ) || secondaryDimensions.find(c => isTemporal(c));

      /* ❷  sparsity check – make sure at least one category has ≥2 groups */
      if (groupingDim) {
        const pairs = {};
        data.forEach(r => {
          const cat = r[bestCategoryColumn];
          const grp = r[groupingDim];
          (pairs[cat] ||= new Set()).add(grp);
        });
        if (!Object.values(pairs).some(set => set.size > 1)) groupingDim = null;
      }

      /* ❸  auto-swap if categories > groups */
      let catCol = bestCategoryColumn;
      if (groupingDim && uniqSize(catCol) > uniqSize(groupingDim)) {
        [catCol, groupingDim] = [groupingDim, catCol];
      }

      /* ❹  decide x-axis categories (TOP-N by metric) */
      const cats = topNCategoriesByMetric(catCol, bestValueColumn);

      /* ----------   🚦 BUILD MAPPING   ---------- */
      if (groupingDim) {
        const groups = getUnique(groupingDim);

        mapping.series = groups.map(g => ({
          name: String(g),
          type: 'bar',
          data: cats.map(cat => ({
            name: cat,
            value: data
              .filter(r => String(r[catCol]) === String(cat) && r[groupingDim] === g)
              .reduce((s, r) => s + safeNumber(r[bestValueColumn]), 0)
          })),
          format: getFmt(bestValueColumn)
        }));

        mapping.yAxis = catCol;          // cats on Y
        mapping.xAxis = bestValueColumn; // values on X
        mapping.valueFormat = getFmt(bestValueColumn);
      } else {
        /* fallback: multiple measures, same logic as before */
        // const measures = [bestValueColumn, ...secondaryMeasures]
        //   .filter(m => getFmt(m) === getFmt(bestValueColumn));

        const measures = [bestValueColumn, ...secondaryMeasures]
          .filter(m => getFmt(m) === getFmt(bestValueColumn));

        if (measures.length < 2) {
          step('SKIPPED – no grouping & <2 measures', chartName);    // ★ NEW
          continue;                                                  // ★ CHANGED
        }
        // if (measures.length < 2) continue;
        if (measures.length === 0) continue; // allow single-measure grouped bars
        mapping.series = measures.map(m => ({
          name: m,
          type: 'bar',
          data: cats.map(cat => ({
            name: cat,
            value: data
              .filter(r => r[catCol] === cat)
              .reduce((s, r) => s + safeNumber(r[m]), 0)
          })),
          format: getFmt(m)
        }));
        mapping.yAxis = catCol;
        mapping.xAxis = 'value';
      }
    }


    /* ▸ Vertical Grouped Bar Chart
       -------------------------------------------------------------- */
    else if (/Vertical Grouped Bar Chart/i.test(chartName)) {

      step('BUILD >> V-GroupedBar', { dims: secondaryDimensions });

      /* ❶  grouping dimension (series) */
      let groupingDim = secondaryDimensions.find(
        c => !isTemporal(c) && stringCols.includes(c)
      ) || secondaryDimensions.find(c => isTemporal(c));

      /* ❷  sparsity check */
      if (groupingDim) {
        const pairs = {};
        data.forEach(r => {
          const cat = r[bestCategoryColumn];
          const grp = r[groupingDim];
          (pairs[cat] ||= new Set()).add(grp);
        });
        if (!Object.values(pairs).some(set => set.size > 1)) groupingDim = null;
      }

      /* ❸  auto-swap: put *more* values on x-axis, fewer on legend */
      let catCol = bestCategoryColumn;
      if (groupingDim && uniqSize(catCol) > uniqSize(groupingDim)) {
        [catCol, groupingDim] = [groupingDim, catCol];
      }

      /* ❹  top-N categories */
      const cats = topNCategoriesByMetric(catCol, bestValueColumn);

      /* ----------   🚦 BUILD MAPPING   ---------- */
      if (groupingDim) {
        const groups = getUnique(groupingDim);

        mapping.series = groups.map(g => ({
          name: String(g),
          type: 'bar',
          data: cats.map(cat => ({
            name: cat,
            value: data
              .filter(r => String(r[catCol]) === String(cat) && r[groupingDim] === g)
              .reduce((s, r) => s + safeNumber(r[bestValueColumn]), 0)
          })),
          format: getFmt(bestValueColumn)
        }));

        mapping.xAxis = catCol;          // cats on X
        mapping.yAxis = bestValueColumn; // values on Y
        mapping.valueFormat = getFmt(bestValueColumn);
      } else {
        /* fallback: multiple measures */
        // const measures = [bestValueColumn, ...secondaryMeasures]
        //   .filter(m => getFmt(m) === getFmt(bestValueColumn));

        const measures = [bestValueColumn, ...secondaryMeasures]
          .filter(m => getFmt(m) === getFmt(bestValueColumn));

        if (measures.length < 2) {
          step('SKIPPED – no grouping & <2 measures', chartName);    // ★ NEW
          continue;                                                  // ★ CHANGED
        }
        // if (measures.length < 2) continue;
        if (measures.length === 0) continue; // allow single-measure grouped bars
        mapping.series = measures.map(m => ({
          name: m,
          type: 'bar',
          data: cats.map(cat => ({
            name: cat,
            value: data
              .filter(r => r[catCol] === cat)
              .reduce((s, r) => s + safeNumber(r[m]), 0)
          })),
          format: getFmt(m)
        }));
        mapping.xAxis = catCol;
        mapping.yAxis = 'value';
      }
    }

    /* ▸ Multi Axis Bar Chart
    -------------------------------------------------------------- */
    else if (/Multi Axis Bar Chart/i.test(chartName)) {

      step('BUILD >> MultiAxis', { measures: [bestValueColumn, ...secondaryMeasures].length });

      // pick measures (limit 3 to control clutter; change if you want more)
      const measures = [bestValueColumn, ...secondaryMeasures].slice(0, 3);
      if (measures.length < 2) {
        step('SKIPPED – need ≥2 measures', 'MultiAxis');
        continue;
      }

      /* ---------- SINGLE-ROW / NO-DIMENSION OVERRIDE ---------- */
      if (forceWideRowMultiAxis) {
        const row = data[0];

        // Try to extract an entity label (PRODUCT_NUMBER) from question or SQL.
        // Fall back to 'Total'.
        const extractEntityLabel = () => {
          // prefer explicit 'P0020' style
          const productMatch = question?.match(/\bP\d+\b/i);
          if (productMatch) return productMatch[0];
          // fallback: string literal in SQL
          const sqlMatch = req.body?.query?.match(/'([^']+)'/);
          if (sqlMatch) return sqlMatch[1];
          return 'Total';
        };
        const label = extractEntityLabel();

        // Can we share one y-axis? Only if all formats match & values close (<=2× spread).
        const sameFmt = measures.every(m => getFmt(m) === getFmt(measures[0]));
        const vals = measures.map(m => safeNumber(row[m]));
        const hi = Math.max(...vals);
        const lo = Math.min(...vals.filter(v => v > 0)) || 1;
        const hiLoRatio = hi / lo;
        const useSingle = sameFmt && hiLoRatio <= 2;

        // mapping.xAxis = '_synthetic_';
        mapping.xAxis = "";

        mapping.xValues = [label];

        mapping.yAxisFormats = useSingle
          ? [getFmt(measures[0])]
          : measures.map(getFmt);

        mapping.yAxes = useSingle
          ? [measures.join(' / ')]
          : measures;

        mapping.series = measures.map((m, idx) => ({
          name: m,
          type: 'bar',
          yAxisIndex: useSingle ? 0 : idx,
          format: getFmt(m),
          data: [{ name: label, value: safeNumber(row[m]) }]
        }));

        mapping.yAxisMins = measures.map(m => safeNumber(row[m]));

        // PUSH NOW because we're about to continue past the common push.
        chart_type_mappings.push({
          chart_type: chartName,
          chart_name: `Measures for ${label}`,
          mapping
        });
        chart_types.push(chartName);
        chart_types_seen.add(chartName);

        step('PUSHED single-row MultiAxis ✔', { label, measures });
        continue; // skip normal multi-row path
      }

      /* ---------- NORMAL (MULTI-ROW) PATH ---------- */
      let categoryDim = !isTemporal(bestCategoryColumn)
        ? bestCategoryColumn
        : dimensionCols.find(c => !isTemporal(c)) || bestCategoryColumn;

      // Axis sharing rule (sameFmt & hiLoRatio<=2)
      const sameFmt = measures.every(m => getFmt(m) === getFmt(measures[0]));
      const vals = measures.map(maxVal);           // per-series max across data
      const hi = Math.max(...vals);
      const lo = Math.min(...vals.filter(v => v > 0)) || 1;
      const hiLoRatio = hi / lo;
      const useSingle = sameFmt && hiLoRatio <= 2;

      if (uniqSize(categoryDim) > MAX_BARS && secondaryDimensions.length) {
        const alt = secondaryDimensions.find(c => !isTemporal(c) && uniqSize(c) <= MAX_BARS);
        if (alt) categoryDim = alt;
      }
      const categories = topCategories(categoryDim);
      if (!categories.length) {
        step('SKIPPED – no data', 'MultiAxis');
        continue;
      }

      mapping.xAxis = categoryDim;
      mapping.xValues = categories;

      mapping.yAxisFormats = useSingle
        ? [getFmt(measures[0])]
        : measures.map(getFmt);

      mapping.yAxes = useSingle
        ? [measures.join(' / ')]
        : measures;

      mapping.series = measures.map((m, idx) => ({
        name: m,
        type: 'bar',
        yAxisIndex: useSingle ? 0 : idx,
        format: getFmt(m),
        data: categories.map(cat => ({
          name: cat,
          value: data
            .filter(r => String(r[categoryDim]) === String(cat))
            .reduce((s, r) => s + safeNumber(r[m]), 0)
        }))
      }));

      mapping.yAxisMins = measures.map(m =>
        Math.min(...mapping.series.find(s => s.name === m).data.map(d => d.value))
      );

      step('MAPPED ✔', 'MultiAxis');
    }


        /* ▸ Mixed Chart (Bar + Line)
       -------------------------------------------------------------- */
    else if (/Mixed Chart/i.test(chartName)) {

      step('BUILD >> MixedChart', { measures: measureCols.length });

      // Skip Mixed in wide-row override; Multi Axis handles that scenario.
      if (forceWideRowMultiAxis) {
        step('SKIPPED – single-row dataset; using Multi Axis instead.', 'MixedChart');
        continue;
      }

      if (measureCols.length < 2) {
        step('SKIPPED – need ≥2 measures', 'MixedChart');
        continue;
      }

      let categoryDim = !isTemporal(bestCategoryColumn)
        ? bestCategoryColumn
        : dimensionCols.find(c => !isTemporal(c)) || bestCategoryColumn;

      if (uniqSize(categoryDim) > MAX_BARS && secondaryDimensions.length) {
        const alt = secondaryDimensions.find(c => !isTemporal(c) && uniqSize(c) <= MAX_BARS);
        if (alt) categoryDim = alt;
      }

      const barMetric = secondaryMeasures[0] || measureCols.find(m => m !== bestValueColumn);
      const lineMetric1 = bestValueColumn;
      const lineMetric2 = secondaryMeasures.find(m => m !== barMetric);

      if (!barMetric || !lineMetric1) {
        step('SKIPPED – metric pick failed', 'MixedChart');
        continue;
      }

      const categories = topCategories(categoryDim);
      if (!categories.length) {
        step('SKIPPED – no data', 'MixedChart');
        continue;
      }

      const sortCats = cats => {
        const isDate = d => !isNaN(new Date(d));
        return isDate(cats[0])
          ? [...cats].sort((a, b) => new Date(a) - new Date(b))
          : cats;
      };
      const xCats = sortCats(categories);

      const sumFor = (cat, metric) =>
        data
          .filter(r => r[categoryDim] === cat)
          .reduce((s, r) => s + safeNumber(r[metric]), 0);

      mapping.xAxis = xCats;

      mapping.barData = [{
        name: barMetric,
        data: xCats.map(cat => sumFor(cat, barMetric)),
        format: getFmt(barMetric)
      }];

      mapping.lineData = [{
        name: lineMetric1,
        data: xCats.map(cat => sumFor(cat, lineMetric1)),
        format: getFmt(lineMetric1)
      }];

      if (lineMetric2 && lineMetric2 !== lineMetric1) {
        mapping.lineData.push({
          name: lineMetric2,
          data: xCats.map(cat => sumFor(cat, lineMetric2)),
          format: getFmt(lineMetric2)
        });
      }

      mapping.barFormat = getFmt(barMetric);
      mapping.lineFormat = mapping.lineData.map(ld => ld.format);

      step('MAPPED ✔', 'MixedChart');
    }



    if (Object.keys(mapping).length && !chart_types_seen.has(chartName)) {
      chart_type_mappings.push({
        chart_type: chartName,
        chart_name: `${bestValueColumn} by ${bestCategoryColumn}`,
        mapping
      });
      chart_types.push(chartName);
      chart_types_seen.add(chartName);          // avoid future duplicates

      /* ❹ ———————— mapping accepted ———————— */
      step('MAPPED ✔', chartName);
    }
  }

  /*──── LAST-CHANCE SAFETY NET ───*/
  if (!chart_type_mappings.length) {
    ['Vertical Column Chart', 'Horizontal Bar Chart']
      .forEach(name => {
        if (chart_types_seen.has(name)) return;          // already have it
        const obj = chartTypes.find(t => t.chart_name === name);
        if (obj) {            // reuse existing mapping logic
          aiChoiceSet.add(norm(name));
          // rebuild mapping for this chart only
          // (wrap your big switch into buildMappingForChartType() if you like,
          // but copying 15 lines twice is fine for now)
          const mapping = { /* same logic as earlier for this type */ };
          if (Object.keys(mapping).length) {
            chart_type_mappings.push({
              chart_type: name,
              chart_name: `${bestValueColumn} by ${bestCategoryColumn}`,
              mapping
            });
            chart_types.push(name);
            chart_types_seen.add(name);
          }
        }
      });
  }

  /*───────────────────────────────────────────────────────────────*
 *  FINAL PURGE — whenever ANY multi-series chart (Grouped ▸      *
 *  Mixed ▸ Multi-Axis) is present, strip ALL single-axis charts. *
 *───────────────────────────────────────────────────────────────*/
  (() => {

    const multiSeriesRe = /(Grouped Bar Chart|Mixed Chart|Multi Axis Bar Chart)/i;
    const singleSeriesRe = /^(Vertical Column Chart|Horizontal Bar Chart|Basic Line Chart|Pie Chart)$/i;

    if (chart_types.some(t => multiSeriesRe.test(t))) {

      /* keep originals for the console trace */
      const before = [...chart_types];

      /* mutate the existing const arrays in place */
      const keepTypes = chart_types.filter(t => !singleSeriesRe.test(t));
      const keepMappings = chart_type_mappings.filter(m => !singleSeriesRe.test(m.chart_type));

      chart_types.length = 0;              // clear
      chart_types.push(...keepTypes);      // refill

      chart_type_mappings.length = 0;
      chart_type_mappings.push(...keepMappings);

      step('PURGE single-series →', { before, after: chart_types });
    }
  })();


  /*────────── tokens & logging ──────────────────────────────────────────*/
  const totalPromptTokens = queryPrompt + chart_prompt_tokens;
  const totalResponseTokens = queryCompletion + chart_completion_tokens;

  try {
    await logTokens({
      adminId,
      dashboardId,
      assetId,
      platform,
      prompt: question,
      totalPromptTokens,
      totalResponseTokens
    });
  } catch (err) {
    console.error('Error logging tokens:', err);
  }

  /*────────── respond ───────────────────────────────────────────────────*/
  return res.json({
    chart_types,
    chart_type_mappings,
    elapsedMs: Date.now() - startTime,
    tokens: { prompt: totalPromptTokens, completion: totalResponseTokens }
  });
};










exports.getSqlServerConnection = async (req, res) => {
  const config = {
    user: 'YOGESHRAIDE',
    password: 'GoldenNeedle123@',
    server: 'meritonserverdemo.database.windows.net', // e.g. 'localhost'
    // database: 'meriton_test', // optional
    options: {
      encrypt: true,               // true for Azure/cloud SQL
      trustServerCertificate: true // true for local/dev, false for production
    }
  };

  let connection;
  try {
    connection = await sql.connect(config);
    // Successfully connected!
    res.json({ success: true, message: 'SQL Server connection established.' });
  } catch (err) {
    res.status(500).json({ success: false, error: 'Failed to connect to SQL Server: ' + err.message });
  } finally {
    if (connection) {
      await connection.close();
    }
  }
};

exports.getSqlServerDatabases = async (req, res) => {
  // use supplied or hardcoded credentials
  const config = {
    user: 'YOGESHRAIDE',
    password: 'GoldenNeedle123@',
    server: 'meritonserverdemo.database.windows.net',
    // Important: initial database, "master" can be used for enumerating all DBs
    database: 'master',
    options: {
      encrypt: true,
      trustServerCertificate: true
    }
  };

  let connection;
  try {
    connection = await sql.connect(config);

    // System databases are master, model, msdb, tempdb — you might want to exclude them
    const result = await connection.request()
      .query(`
        SELECT name 
        FROM sys.databases
        WHERE name NOT IN ('master', 'tempdb', 'model', 'msdb')
        ORDER BY name
      `);

    res.json({ databases: result.recordset });
  } catch (err) {
    res.status(500).json({ error: 'Error fetching databases: ' + err.message });
  } finally {
    if (connection) {
      await connection.close();
    }
  }
};


exports.getSqlServerSchemas = async (req, res) => {
const config = {
    user: 'YOGESHRAIDE',
    password: 'GoldenNeedle123@',
    server: 'meritonserverdemo.database.windows.net', // e.g. 'localhost'
    // database: 'meriton_test', // optional
    options: {
      encrypt: true,               // true for Azure/cloud SQL
      trustServerCertificate: true // true for local/dev, false for production
    }
  };

  let connection;
  try {
    connection = await sql.connect(config);
    const result = await connection.request()
      .query(`SELECT name FROM sys.schemas`);

    // Result.rows for Snowflake, result.recordset for mssql
    res.json({ schemas: result.recordset });
  } catch (err) {
    res.status(500).json({ error: 'Error fetching schemas: ' + err.message });
  } finally {
    if (connection) {
      await connection.close();
    }
  }
};

// userOperations.js

exports.getSqlServerTables = async (req, res) => {
const config = {
    user: 'YOGESHRAIDE',
    password: 'GoldenNeedle123@',
    server: 'meritonserverdemo.database.windows.net', // e.g. 'localhost'
    // database: 'meriton_test', // optional
    options: {
      encrypt: true,               // true for Azure/cloud SQL
      trustServerCertificate: true // true for local/dev, false for production
    }
  };

  let connection;
  try {
    connection = await sql.connect(config);
    // This query fetches tables and their schemas
    const result = await connection.request()
      .query(`
        SELECT TABLE_SCHEMA, TABLE_NAME
        FROM INFORMATION_SCHEMA.TABLES
        WHERE TABLE_TYPE = 'BASE TABLE'
        ORDER BY TABLE_SCHEMA, TABLE_NAME
      `);

    res.json({ tables: result.recordset });
  } catch (err) {
    res.status(500).json({ error: 'Error fetching tables: ' + err.message });
  } finally {
    if (connection) {
      await connection.close();
    }
  }
};
