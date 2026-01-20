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
const { emailQueue, MAX_ATTEMPTS } = require("./emailServer");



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

// --- Email templates (exact content you provided) ---
function buildWelcomeEmail(firstName) {
  const subject = `Welcome to ChirtaVastra, ${firstName}! 🎨`;
  const html = `
    <div style="font-family:Arial,Helvetica,sans-serif;line-height:1.6;">
      <p>Hey, ${firstName},</p>
      <p>Thanks for joining us at ChirtaVastra! We’re all about celebrating hand-printed Kota Doriya – whether you’re in the mood for sarees, suits, shirts, or tops, we’ve got smiles (and colors) waiting for you.</p>
      <p>Think of this as your ticket to a closet full of unique, breezy styles. Every piece here is crafted with love, so you’ll always stand out without ever trying too hard.</p>
      <p>If you’ve got questions or just want to chat about prints and patterns, we’re here for it!</p>
      <p>Let’s make getting dressed way more fun.</p>
      <p>Catch you inside,<br/>The ChirtaVastra Team</p>
    </div>
  `;
  return { subject, html };
}

function buildResetEmail(firstName, otp) {
  const subject = "Your ChirtaVastra Password Code";
  const html = `
    <div style="font-family:Arial,Helvetica,sans-serif;line-height:1.6;">
      <p>Hey, ${firstName},</p>
      <p>You asked to reset your password. Use this code: <strong>${otp}</strong></p>
      <p>If this wasn’t you, just ignore this email.</p>
      <p>Need help? Just reply to us!</p>
      <p>Cheers,<br/>The ChirtaVastra Team</p>
    </div>
  `;
  return { subject, html };
}
function enqueueEmail(toEmail, subject, html) {
  return emailQueue.add(
    { toEmail, subject, html },
    { removeOnComplete: true, attempts: MAX_ATTEMPTS, backoff: { type: "exponential", delay: 5000 } }
  );
}


//////////////////////////////////////////////////////////////////////////////////////////////////////////
// //////////////// LOG EVENT : To loge every event of the customer in the website ///////////////////////
//////////////////////////////////////////////////////////////////////////////////////////////////////////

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


//////////////////////////////////////////////////////////////////////////////////////////////////////////
///////////////////////  Login and Reset Password Process  ///////////////////////////////////////////////
//////////////////////////////////////////////////////////////////////////////////////////////////////////


exports.login = function (request, response) {
  const connection =
    connectionProvider.mysqlConnectionStringProvider.getMysqlConnection();

  const email = (request.body.email || "").toLowerCase().trim();
  const password = request.body.password || "";

  if (!email || !password) {
    response.send("Invalid Credentials"); // keep same simple envelope
    connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(connection);
    return;
  }

  const selectQuery = `
    SELECT id, first_name, last_name, email, password_hash, role, is_email_verified, created_at, last_updated_at
    FROM users
    WHERE email = ?
    LIMIT 1
  `;

  connection.query(selectQuery, [email], function (err, rows, fields) {
    if (err) {
      console.log("Error", err);
      response.status(500).send({ error: err });
      connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(connection);
      return;
    }

    if (!rows.length) {
      response.send("User not found");
      connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(connection);
      return;
    }

    const user = rows[0];

    if (!user.password_hash) {
      response.status(401).send("Password not set yet");
      connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(connection);
      return;
    }

    const isAuthenticated = bcrypt.compareSync(password, user.password_hash);
    if (!isAuthenticated) {
      response.send("Invalid Credentials");
      connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(connection);
      return;
    }

    // Build payload similar to your previous style
    const resToSend = {
      userId: user.id,
      firstName: user.first_name,
      lastName: user.last_name,
      email: user.email,
      role: user.role, // 0=admn, 1=customer
      emailVerified: !!user.is_email_verified,
    };

    const token = jwt.sign(resToSend, process.env.SECRET_KEY, { expiresIn: "20m" });
    response.send(token);

    connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(connection);
  });
};


exports.signup = function (request, response) {
  const connection =
    connectionProvider.mysqlConnectionStringProvider.getMysqlConnection();

  const firstName = (request.body.firstName || "").trim();
  const lastName = (request.body.lastName || "").trim();
  const emailRaw = (request.body.email || "").trim();
  const password = request.body.password || "";

  const email = emailRaw.toLowerCase();

  if (!firstName || !lastName || !email || !password) {
    response.status(400).send({ error: "Missing required fields" });
    connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(connection);
    return;
  }

  // 1) Check if user already exists
  const checkQuery = `SELECT id FROM users WHERE email = ? LIMIT 1`;
  connection.query(checkQuery, [email], function (err, rows) {
    if (err) {
      console.log("Error", err);
      response.status(500).send({ error: err });
      connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(connection);
      return;
    }

    if (rows.length) {
      response.status(409).send("User already exists");
      connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(connection);
      return;
    }

    // 2) Create user (default role=0 for now, email not verified)
    const passwordHash = bcrypt.hashSync(password, 10);
    const insertQuery = `
      INSERT INTO users (first_name, last_name, email, password_hash, role,  created_at, last_updated_at)
      VALUES (?, ?, ?, ?, ?, NOW(), NOW())
    `;
    const payload = [firstName, lastName, email, passwordHash, 1]; // Change this line back to 1 for customer role: const payload = [firstName, lastName, email, passwordHash, 1];

    connection.query(insertQuery, payload, function (err2, result) {
      if (err2) {
        console.log("Error", err2);
        // Handle duplicate email race condition gracefully
        if (err2.code === "ER_DUP_ENTRY") {
          response.status(409).send("User already exists");
        } else {
          response.status(500).send({ error: err2 });
        }
        connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(connection);
        return;
      }

      const resToSend = {
        userId: result.insertId,
        firstName,
        lastName,
        email,
        role: 1,           // 0=admin, 1=customer (This also needs to be changed if you change the payload role)
        emailVerified: false
      };

      const token = jwt.sign(resToSend, process.env.SECRET_KEY, { expiresIn: "20m" });
      response.status(201).send(token);
      try {
        const { subject, html } = buildWelcomeEmail(firstName);
        enqueueEmail(email, subject, html);
      } catch (e) {
        console.log("Welcome email enqueue error:", e.message);
      }

      connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(connection);
    });
  });
};

// exports.requestPasswordReset = function (request, response) {
//   const connection =
//     connectionProvider.mysqlConnectionStringProvider.getMysqlConnection();

//   const email = (request.body.email || "").toLowerCase().trim();
//   if (!email) {
//     response.send("Invalid Credentials");
//     connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(connection);
//     return;
//   }

//   const selectUser = `
//     SELECT id, first_name, email
//     FROM users
//     WHERE email = ?
//     LIMIT 1
//   `;

//   connection.query(selectUser, [email], function (err, rows) {
//     if (err) {
//       console.log("Error", err);
//       response.status(500).send({ error: err });
//       connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(connection);
//       return;
//     }

//     if (!rows.length) {
//       response.send("User not found");
//       connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(connection);
//       return;
//     }

//     const user = rows[0];
//     const otp = (Math.floor(100000 + Math.random() * 900000)).toString(); // 6-digit

//     // Invalidate any previous active OTPs for this user/email
//     const invalidate = `
//       UPDATE customers_otps
//       SET is_used = 1, status = 'expired'
//       WHERE user_id = ? AND email = ? AND is_used = 0
//     `;

//     connection.query(invalidate, [user.id, user.email], function (errInv) {
//       if (errInv) {
//         console.log("Error", errInv);
//         response.status(500).send({ error: errInv });
//         connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(connection);
//         return;
//       }

//       const insertOtp = `
//         INSERT INTO customers_otps
//           (user_id, email, otp_code, is_used, created_at, expires_at, status)
//         VALUES
//           (?, ?, ?, 0, NOW(), DATE_ADD(NOW(), INTERVAL 60 SECOND), 'active')
//       `;

//       connection.query(insertOtp, [user.id, user.email, otp], function (errIns) {
//         if (errIns) {
//           console.log("Error", errIns);
//           response.status(500).send({ error: errIns });
//           connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(connection);
//           return;
//         }

//         // Fire-and-forget email
//         try {
//           const { subject, html } = buildResetEmail(user.first_name, otp);
//           enqueueEmail(user.email, subject, html);
//         } catch (e) {
//           console.log("Password reset email enqueue error:", e.message);
//         }

//         response.send("OTP sent");
//         connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(connection);
//       });
//     });
//   });
// };

// exports.verifyPasswordOtp = function (request, response) {
//   const connection =
//     connectionProvider.mysqlConnectionStringProvider.getMysqlConnection();

//   const email = (request.body.email || "").toLowerCase().trim();
//   const otp = (request.body.otp || "").trim();

//   if (!email || !otp) {
//     response.send("Invalid Credentials");
//     connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(connection);
//     return;
//   }

//   // Fetch latest active, unused OTP for this email & code
//   const findOtp = `
//     SELECT id, expires_at, is_used, status
//     FROM customers_otps
//     WHERE email = ? AND otp_code = ? AND is_used = 0 AND status = 'active'
//     ORDER BY id DESC
//     LIMIT 1
//   `;

//   connection.query(findOtp, [email, otp], function (err, rows) {
//     if (err) {
//       console.log("Error", err);
//       response.status(500).send({ error: err });
//       connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(connection);
//       return;
//     }

//     if (!rows.length) {
//       response.send("Invalid or expired OTP");
//       connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(connection);
//       return;
//     }

//     const row = rows[0];
//     // Check time expiry
//     const checkExpiry = `
//       SELECT NOW() <= ? AS valid
//     `;
//     connection.query(checkExpiry, [row.expires_at], function (err2, rows2) {
//       if (err2) {
//         console.log("Error", err2);
//         response.status(500).send({ error: err2 });
//         connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(connection);
//         return;
//       }

//       const valid = rows2[0]?.valid === 1;
//       if (!valid) {
//         // Mark it expired for cleanliness
//         const expireNow = `
//           UPDATE customers_otps
//           SET status = 'expired'
//           WHERE id = ? AND status = 'active'
//           LIMIT 1
//         `;
//         connection.query(expireNow, [row.id], function () {
//           // ignore update errors here
//           response.send("Invalid or expired OTP");
//           connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(connection);
//         });
//         return;
//       }

//       response.send("OTP verified");
//       connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(connection);
//     });
//   });
// };


// exports.resetPassword = function (request, response) {
//   const connection =
//     connectionProvider.mysqlConnectionStringProvider.getMysqlConnection();

//   const email = (request.body.email || "").toLowerCase().trim();
//   const otp = (request.body.otp || "").trim();
//   const newPassword = request.body.newPassword || "";

//   if (!email || !otp || !newPassword) {
//     response.send("Invalid Credentials");
//     connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(connection);
//     return;
//   }

//   // 1) Verify user exists
//   const selectUser = `
//     SELECT id
//     FROM users
//     WHERE email = ?
//     LIMIT 1
//   `;
//   connection.query(selectUser, [email], function (errU, rowsU) {
//     if (errU) {
//       console.log("Error", errU);
//       response.status(500).send({ error: errU });
//       connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(connection);
//       return;
//     }
//     if (!rowsU.length) {
//       response.send("User not found");
//       connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(connection);
//       return;
//     }

//     const userId = rowsU[0].id;

//     // 2) Validate OTP (must be active, unused, and not expired)
//     const findOtp = `
//       SELECT id, expires_at
//       FROM customers_otps
//       WHERE user_id = ? AND email = ? AND otp_code = ? AND is_used = 0 AND status = 'active'
//       ORDER BY id DESC
//       LIMIT 1
//     `;

//     connection.query(findOtp, [userId, email, otp], function (errO, rowsO) {
//       if (errO) {
//         console.log("Error", errO);
//         response.status(500).send({ error: errO });
//         connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(connection);
//         return;
//       }
//       if (!rowsO.length) {
//         response.send("Invalid or expired OTP");
//         connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(connection);
//         return;
//       }

//       const otpRow = rowsO[0];

//       // 3) Check time
//       const checkExpiry = `SELECT NOW() <= ? AS valid`;
//       connection.query(checkExpiry, [otpRow.expires_at], function (errC, rowsC) {
//         if (errC) {
//           console.log("Error", errC);
//           response.status(500).send({ error: errC });
//           connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(connection);
//           return;
//         }
//         const valid = rowsC[0]?.valid === 1;
//         if (!valid) {
//           // Expire it
//           const expireNow = `
//             UPDATE customers_otps
//             SET status = 'expired'
//             WHERE id = ? AND status = 'active'
//             LIMIT 1
//           `;
//           connection.query(expireNow, [otpRow.id], function () {
//             response.send("Invalid or expired OTP");
//             connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(connection);
//           });
//           return;
//         }

//         // 4) Update password and consume OTP (do updates sequentially)
//         const newHash = bcrypt.hashSync(newPassword, 10);

//         const updatePwd = `
//           UPDATE users
//           SET password_hash = ?, last_updated_at = NOW()
//           WHERE id = ?
//           LIMIT 1
//         `;

//         connection.query(updatePwd, [newHash, userId], function (errP) {
//           if (errP) {
//             console.log("Error", errP);
//             response.status(500).send({ error: errP });
//             connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(connection);
//             return;
//           }

//           const consumeOtp = `
//             UPDATE customers_otps
//             SET is_used = 1, status = 'expired'
//             WHERE id = ? AND is_used = 0
//             LIMIT 1
//           `;

//           connection.query(consumeOtp, [otpRow.id], function (errX) {
//             if (errX) {
//               console.log("Error", errX);
//               // password already changed; still report success per UX, but log error
//             }
//             response.send("Password updated");
//             connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(connection);
//           });
//         });
//       });
//     });
//   });
// };



/** 1) Request OTP (creates 60s code, invalidates any active one) */
exports.requestPasswordReset = function (request, response) {
  const connection =
    connectionProvider.mysqlConnectionStringProvider.getMysqlConnection();

  const email = (request.body.email || "").toLowerCase().trim();
  if (!email) {
    response.send("Invalid Credentials");
    connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(connection);
    return;
  }

  const selectUser = `
    SELECT id, first_name, email
    FROM users
    WHERE email = ?
    LIMIT 1
  `;

  connection.query(selectUser, [email], function (err, rows) {
    if (err) {
      console.log("Error", err);
      response.status(500).send({ error: err });
      connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(connection);
      return;
    }
    if (!rows.length) {
      response.send("User not found");
      connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(connection);
      return;
    }

    const user = rows[0];
    const otp = (Math.floor(100000 + Math.random() * 900000)).toString();

    const invalidate = `
      UPDATE customers_otps
      SET is_used = 1, status = 'expired'
      WHERE user_id = ? AND email = ? AND is_used = 0 AND status = 'active'
    `;

    connection.query(invalidate, [user.id, user.email], function (errInv) {
      if (errInv) {
        console.log("Error", errInv);
        response.status(500).send({ error: errInv });
        connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(connection);
        return;
      }

      const insertOtp = `
        INSERT INTO customers_otps
          (user_id, email, otp_code, is_used, created_at, expires_at, status)
        VALUES
          (?, ?, ?, 0, NOW(), DATE_ADD(NOW(), INTERVAL 60 SECOND), 'active')
      `;

      connection.query(insertOtp, [user.id, user.email, otp], function (errIns) {
        if (errIns) {
          console.log("Error", errIns);
          response.status(500).send({ error: errIns });
          connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(connection);
          return;
        }

        try {
          const { subject, html } = buildResetEmail(user.first_name, otp);
          enqueueEmail(user.email, subject, html);
        } catch (e) {
          console.log("Password reset email enqueue error:", e.message);
        }

        response.send("OTP sent");
        connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(connection);
      });
    });
  });
};

/** 2) Verify OTP (does not consume; checks 60s expiry and status) */
exports.verifyPasswordOtp = function (request, response) {
  const connection =
    connectionProvider.mysqlConnectionStringProvider.getMysqlConnection();

  const email = (request.body.email || "").toLowerCase().trim();
  const otp = (request.body.otp || "").trim();

  if (!email || !otp) {
    response.send("Invalid Credentials");
    connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(connection);
    return;
  }

  const findOtp = `
    SELECT id, expires_at
    FROM customers_otps
    WHERE email = ? AND otp_code = ? AND is_used = 0 AND status = 'active'
    ORDER BY id DESC
    LIMIT 1
  `;

  connection.query(findOtp, [email, otp], function (err, rows) {
    if (err) {
      console.log("Error", err);
      response.status(500).send({ error: err });
      connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(connection);
      return;
    }
    if (!rows.length) {
      response.send("Invalid OTP");
      connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(connection);
      return;
    }

    const row = rows[0];
    const checkExpiry = `SELECT NOW() <= ? AS valid`;
    connection.query(checkExpiry, [row.expires_at], function (err2, rows2) {
      if (err2) {
        console.log("Error", err2);
        response.status(500).send({ error: err2 });
        connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(connection);
        return;
      }

      const valid = rows2[0]?.valid === 1;
      if (!valid) {
        const expireNow = `
          UPDATE customers_otps
          SET status = 'expired'
          WHERE id = ? AND status = 'active'
          LIMIT 1
        `;
        connection.query(expireNow, [row.id], function () {
          response.send("OTP expired");
          connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(connection);
        });
        return;
      }

      response.send("OTP verified");
      connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(connection);
    });
  });
};

/** 3) Reset Password (verifies + consumes; rejects if >60s) */
exports.resetPassword = function (request, response) {
  const connection =
    connectionProvider.mysqlConnectionStringProvider.getMysqlConnection();

  const email = (request.body.email || "").toLowerCase().trim();
  const otp = (request.body.otp || "").trim();
  const newPassword = request.body.newPassword || "";

  if (!email || !otp || !newPassword) {
    response.send("Invalid Credentials");
    connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(connection);
    return;
  }

  const selectUser = `
    SELECT id
    FROM users
    WHERE email = ?
    LIMIT 1
  `;
  connection.query(selectUser, [email], function (errU, rowsU) {
    if (errU) {
      console.log("Error", errU);
      response.status(500).send({ error: errU });
      connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(connection);
      return;
    }
    if (!rowsU.length) {
      response.send("User not found");
      connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(connection);
      return;
    }
    const userId = rowsU[0].id;

    const findOtp = `
      SELECT id, expires_at
      FROM customers_otps
      WHERE user_id = ? AND email = ? AND otp_code = ? AND is_used = 0 AND status = 'active'
      ORDER BY id DESC
      LIMIT 1
    `;
    connection.query(findOtp, [userId, email, otp], function (errO, rowsO) {
      if (errO) {
        console.log("Error", errO);
        response.status(500).send({ error: errO });
        connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(connection);
        return;
      }
      if (!rowsO.length) {
        response.send("Invalid OTP");
        connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(connection);
        return;
      }

      const otpRow = rowsO[0];
      const checkExpiry = `SELECT NOW() <= ? AS valid`;
      connection.query(checkExpiry, [otpRow.expires_at], function (errC, rowsC) {
        if (errC) {
          console.log("Error", errC);
          response.status(500).send({ error: errC });
          connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(connection);
          return;
        }
        const valid = rowsC[0]?.valid === 1;
        if (!valid) {
          const expireNow = `
            UPDATE customers_otps
            SET status = 'expired'
            WHERE id = ? AND status = 'active'
            LIMIT 1
          `;
          connection.query(expireNow, [otpRow.id], function () {
            response.send("OTP expired");
            connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(connection);
          });
          return;
        }

        const newHash = bcrypt.hashSync(newPassword, 10);
        const updatePwd = `
          UPDATE users
          SET password_hash = ?, last_updated_at = NOW()
          WHERE id = ?
          LIMIT 1
        `;
        connection.query(updatePwd, [newHash, userId], function (errP) {
          if (errP) {
            console.log("Error", errP);
            response.status(500).send({ error: errP });
            connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(connection);
            return;
          }

          const consumeOtp = `
            UPDATE customers_otps
            SET is_used = 1, status = 'expired'
            WHERE id = ? AND is_used = 0
            LIMIT 1
          `;
          connection.query(consumeOtp, [otpRow.id], function (errX) {
            if (errX) {
              console.log("Error", errX);
              // password already changed; still return success
            }
            response.send("Password updated");
            connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(connection);
          });
        });
      });
    });
  });
};

/** 4) Cancel/Back to login → expire any active OTPs for this email */
exports.cancelPasswordReset = function (request, response) {
  const connection =
    connectionProvider.mysqlConnectionStringProvider.getMysqlConnection();

  const email = (request.body.email || "").toLowerCase().trim();
  if (!email) {
    response.send("Invalid Credentials");
    connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(connection);
    return;
  }

  const expireAll = `
    UPDATE customers_otps
    SET is_used = 1, status = 'expired'
    WHERE email = ? AND is_used = 0 AND status = 'active'
  `;
  connection.query(expireAll, [email], function (err, result) {
    if (err) {
      console.log("Error", err);
      response.status(500).send({ error: err });
      connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(connection);
      return;
    }
    response.send("OTP expired");
    connectionProvider.mysqlConnectionStringProvider.closeMysqlConnection(connection);
  });
};
