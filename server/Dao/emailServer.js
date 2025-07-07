




// const Queue = require("bull");
// const emailQueue = new Queue("emailQueue", {
//   redis: { host: "localhost", port: 6379 },
// });
// const failedEmailQueue = new Queue("failedEmailQueue", {
//   redis: { host: "localhost", port: 6379 },
// });

// const { sendEmail, sendEmailOutlook } = require("./emailSender");

// const BATCH_SIZE = 10; // Emails per batch
// const BATCH_INTERVAL = 60 * 1000; // 1-minute interval
// const MAX_RETRIES = 5;

// let processingInterval = null; // Stores the interval ID

// // ✅ Validate job data before processing
// emailQueue.process(async (job) => {
//   try {
//     const { user, content, subject, emailSender, pass, emailPlatform } = job.data;
//     const retryCount = job.data.retryCount || 0;

//     // 🚨 Early validation: Reject invalid jobs
//     if (!Array.isArray(user) || user.length < 3 || !user[2]) {
//       console.warn(`⚠️ Skipping job with invalid user data:`, job.data);
//       return;
//     }

//     if (emailPlatform === "Gmail") {
//       await sendEmail(user[2], subject, content, emailSender, pass);
//     } else if (emailPlatform === "Outlook") {
//       await sendEmailOutlook(user[2], subject, content, emailSender, pass);
//     }

//     console.log(`✅ Email sent successfully to ${user[2]}`);
//   } catch (error) {
//     const email = job.data?.user?.[2] || "Unknown";
//     console.error(`❌ Failed to send email to ${email}: ${error.message}`);

//     const retryCount = job.data?.retryCount || 0;

//     if (retryCount < MAX_RETRIES) {
//       const delay = Math.pow(2, retryCount) * 5000; // Exponential backoff
//       console.log(`🔄 Retrying in ${delay / 1000} seconds...`);

//       await emailQueue.add(
//         { ...job.data, retryCount: retryCount + 1 },
//         { delay, removeOnComplete: true }
//       );
//     } else {
//       console.error(`🚨 Max retries reached for ${email}. Moving to failed queue.`);
//       await failedEmailQueue.add(job.data);
//     }
//   }
// });

// // ✅ Function to process emails in batches
// async function processEmailBatch() {
//   const jobs = await emailQueue.getJobs(["waiting"]);

//   if (jobs.length === 0) {
//     console.log("✅ No pending emails to process. Stopping batch processing.");
//     stopProcessing();
//     return;
//   }

//   console.log(`📩 Processing batch of ${Math.min(jobs.length, BATCH_SIZE)} emails`);

//   const batch = jobs.slice(0, BATCH_SIZE);
//   await Promise.all(batch.map((job) => emailQueue.process(job)));
// }

// // ✅ Dynamically starts or stops the batch processing interval
// async function checkAndStartProcessing() {
//   const jobs = await emailQueue.getJobs(["waiting"]);

//   if (jobs.length > 0 && !processingInterval) {
//     console.log("🚀 Starting batch processing...");
//     processingInterval = setInterval(processEmailBatch, BATCH_INTERVAL);
//   } else if (jobs.length === 0 && processingInterval) {
//     stopProcessing();
//   }
// }

// // ✅ Stops batch processing when no jobs are left
// function stopProcessing() {
//   if (processingInterval) {
//     clearInterval(processingInterval);
//     processingInterval = null;
//     console.log("🛑 Stopped batch processing.");
//   }
// }

// // ✅ Trigger batch processing when a new job is added
// emailQueue.on("added", async () => {
//   console.log("🔔 New job detected in waiting state. Checking queue...");
//   await checkAndStartProcessing();
// });

// // ✅ Clean up completed & failed jobs periodically
// async function cleanQueues() {
//   try {
//     await emailQueue.clean(5000, "completed");
//     console.log("✅ Cleaned completed jobs");

//     await emailQueue.clean(5000, "failed");
//     console.log("✅ Cleaned failed jobs");
//   } catch (err) {
//     console.error("❌ Error cleaning jobs:", err);
//   }
// }
// cleanQueues();

// // ✅ Event Listeners
// emailQueue.on("completed", async (job) => {
//   console.log(`✅ Email job completed for ${job.data?.user?.[2] || "Unknown"}`);
//   await checkAndStartProcessing(); // Check if processing needs to continue
// });

// // ✅ Ensuring failed event triggers only for real failures
// emailQueue.on("failed", async (job, err) => {
//   if (!job.data || !job.data.user || !job.data.user[2]) {
//     console.warn(`⚠️ Skipping failed event for job with missing user data.`);
//     return;
//   }

//   console.error(`❌ Email job failed for ${job.data.user[2]}, Error: ${err.message}`);
//   await checkAndStartProcessing(); // Re-evaluate if processing should continue
// });

// module.exports = emailQueue;





//-------------------------------Currently working--------------------------------------------


const Queue = require("bull");
const emailQueue = new Queue("emailQueue", {
  redis: { host: "localhost", port: 6379 },
  limiter: {
    max: 20,
    duration: 60 * 1000,
  },
});
const failedEmailQueue = new Queue("failedEmailQueue", {
    redis: { host: "localhost", port: 6379 },
  });

const { sendEmail, sendEmailOutlook } = require("./emailSender");

const BATCH_SIZE = 10; // Emails per batch
const BATCH_INTERVAL = 60 * 1000 * 5; // 5 minute interval
const MAX_RETRIES = 5;

// ✅ Process each job as it arrives
emailQueue.process(async (job) => {
  try {
    const { user, content, subject, emailSender, pass, emailPlatform, retryCount = 0 } = job.data;

    if (emailPlatform === "Gmail") {
      await sendEmail(user[2], subject, content, emailSender, pass);
    } else if (emailPlatform === "Outlook") {
      await sendEmailOutlook(user[2], subject, content, emailSender, pass);
    }

    console.log(`✅ Email sent successfully to ${user[2]}`);
  } catch (error) {
    console.error(`❌ Failed to send email to ${job.data.user[2]}: ${error.message}`);

    if (job.data.retryCount < MAX_RETRIES) {
      const delay = Math.pow(2, retryCount) * 5000; // Exponential backoff (5s, 10s, etc.)
      console.log(`🔄 Retrying in ${delay / 1000} seconds...`);

      await emailQueue.add(
        { ...job.data, retryCount: retryCount + 1 },
        { delay, removeOnComplete: true }
      );
    } else {
      console.error(`🚨 Max retries reached for ${job.data.user[2]}. Moving to failed queue.`);
      await failedEmailQueue.add(job.data); // Store permanently failed emails
    }
  }
});

// ✅ Batch Processing Every 1 Minute (Failsafe)
async function processEmailBatch() {
  const jobs = await emailQueue.getJobs(["waiting"]);

  if (jobs.length === 0) {
    console.log("✅ No pending emails to process.");
    return;
  }

  console.log(`Processing batch of ${Math.min(jobs.length, BATCH_SIZE)} emails`);

  const batch = jobs.slice(0, BATCH_SIZE);
  await Promise.all(batch.map((job) => emailQueue.process(job)));
}

// ✅ Runs every minute in case some jobs are stuck
setInterval(processEmailBatch, BATCH_INTERVAL);

async function cleanQueues() {
  try {
    await emailQueue.clean(5000, "completed");
    console.log("✅ Cleaned completed jobs");

    await emailQueue.clean(5000, "failed");
    console.log("✅ Cleaned failed jobs");
  } catch (err) {
    console.error("❌ Error cleaning jobs:", err);
  }
}
// ✅ Remove completed/failed jobs to prevent re-processing
// await emailQueue.clean(5000, "completed");
// await emailQueue.clean(5000, "failed");
cleanQueues();

// ✅ Event Listeners
emailQueue.on("completed", (job) => {
  console.log(`✅ Email job completed for ${job.data.user[2]}`);
});

emailQueue.on("failed", (job, err) => {
  console.error(`❌ Email job failed for ${job.data.user[2]}, Error: ${err.message}`);
});

module.exports = emailQueue;




///---------------------------------------------------------------------------------------------------///

// const Queue = require("bull");
// const { sendEmail, sendEmailOutlook } = require("./emailSender");

// // Redis queue setup
// const emailQueue = new Queue("emailQueue", {
//   redis: { host: "localhost", port: 6379 },
// });

// const failedEmailQueue = new Queue("failedEmailQueue", {
//   redis: { host: "localhost", port: 6379 },
// });

// // Email sending configurations
// const BATCH_SIZE = 10; // Emails per batch
// const BATCH_INTERVAL = 60 * 1000; // 1-minute interval
// const MAX_RETRIES = 5; // Max retry attempts

// // Process email queue in batches
// async function processEmailBatch() {
//   try {
//     const waitingJobs = await emailQueue.getJobs(["waiting"]); // Fetch only jobs that are not yet processed
//     // console.log("Waiting", waitingJobs);
//     if (waitingJobs.length === 0) {
//       console.log("✅ No new emails to process.");
//       return; // Stop processing if no new jobs
//     }

//     const batch = waitingJobs.slice(0, BATCH_SIZE);
//     console.log(`📤 Processing batch of ${batch.length} emails`);

//     await Promise.allSettled(
//       batch.map(async (job) => {
//         try {
//           const { user, content, subject, emailSender, pass, emailPlatform, retryCount = 0 } = job.data;
//           console.log(`📨 Sending email to: ${user[2]}`);

//           let response;
//           if (emailPlatform === "Gmail") {
//             response = await sendEmail(user[2], subject, content, emailSender, pass);
//           } else if (emailPlatform === "Outlook") {
//             response = await sendEmailOutlook(user[2], subject, content, emailSender, pass);
//           }

//           if (!response) throw new Error("Email send failure: No response from SMTP");

//           console.log(`✅ Email sent successfully to ${user[2]}`);

//           // await job.moveToCompleted();
//           await emailQueue.removeJobs(job.id); // ✅ Ensure job is removed from queue
//         } catch (error) {
//           console.error(`❌ Failed to send email to ${user[2]}: ${error.message}`);

//           if (retryCount < MAX_RETRIES) {
//             const delay = Math.pow(2, retryCount) * 5000; // Exponential backoff (5s, 10s, etc.)
//             console.log(`🔄 Retrying in ${delay / 1000} seconds...`);
//             await emailQueue.add(
//               { ...job.data, retryCount: retryCount + 1 },
//               { delay, removeOnComplete: true, removeOnFail: true }
//             );
//           } else {
//             console.error(`🚨 Max retries reached for ${user[2]}. Moving to failed queue.`);
//             await failedEmailQueue.add(job.data);
//             await job.moveToFailed({ message: "Max retries reached" });
//           }
//         }
//       })
//     );

//     // ✅ Remove completed and failed jobs after processing
//     await emailQueue.clean(5000, "completed");
//     await emailQueue.clean(5000, "failed");

//     // ✅ Only schedule next batch if jobs exist
//     if ((await emailQueue.count()) > 0) {
//       setTimeout(processEmailBatch, BATCH_INTERVAL);
//     }
//   } catch (error) {
//     console.error("⚠️ Error in batch processing:", error.message);
//   }
// }

// // Start batch processing on server start only once
// setTimeout(async () => {
//   if ((await emailQueue.count()) > 0) {
//     processEmailBatch();
//   }
// }, 5000);

// // Event listeners
// emailQueue.on("completed", async (job) => {
//   console.log(`✅ Email job completed for ${job.data.user[2]}`);
//   await emailQueue.removeJobs(job.id); // ✅ Extra check to ensure completed jobs are removed
// });

// emailQueue.on("failed", (job, err) => {
//   console.error(`❌ Email job failed for ${job.data.user[2]}, Error: ${err.message}`);
// });

// module.exports = emailQueue;



///------------------------------------------------------------------------------------------------------///



// const Queue = require("bull");
// const { sendEmail, sendEmailOutlook } = require("./emailSender");

// // Redis queue setup
// const emailQueue = new Queue("emailQueue", {
//   redis: { host: "localhost", port: 6379 },
// });

// const failedEmailQueue = new Queue("failedEmailQueue", {
//   redis: { host: "localhost", port: 6379 },
// });

// // Batch settings
// const BATCH_SIZE = 10; // Max emails per batch
// const BATCH_INTERVAL = 60 * 1000; // 1-minute interval
// const MAX_RETRIES = 5; // Max retry attempts

// // Process email queue in batches
// async function processEmailBatch() {
//   try {
//     const jobs = await emailQueue.getJobs(["waiting"]); // Get only waiting jobs
//     console.log(`📝 Total pending emails: ${jobs.length}`);

//     if (jobs.length === 0) {
//       console.log("✅ No pending emails to process.");
//       return;
//     }

//     const batch = jobs.slice(0, BATCH_SIZE); // Take first N jobs
//     console.log(`📤 Processing batch of ${batch.length} emails`);

//     await Promise.allSettled(
//       batch.map(async (job) => {
//         try {
//           const { user, content, subject, emailSender, pass, emailPlatform, retryCount = 0 } = job.data;
//           console.log(`📨 Sending email to: ${user[2]}`);

//           let response;
//           if (emailPlatform === "Gmail") {
//             response = await sendEmail(user[2], subject, content, emailSender, pass);
//           } else if (emailPlatform === "Outlook") {
//             response = await sendEmailOutlook(user[2], subject, content, emailSender, pass);
//           }

//           if (!response) throw new Error("Email send failure: No response from SMTP");

//           console.log(`✅ Email sent successfully to ${user[2]}`);
//           await job.moveToCompleted();
//           await job.remove(); // ✅ Remove job to prevent reprocessing
//         } catch (error) {
//           console.error(`❌ Failed to send email to ${user[2]}: ${error.message}`);

//           if (retryCount < MAX_RETRIES) {
//             const delay = Math.pow(2, retryCount) * 5000; // Exponential backoff
//             console.log(`🔄 Retrying in ${delay / 1000} seconds...`);
//             await emailQueue.add(
//               { ...job.data, retryCount: retryCount + 1 },
//               { delay }
//             );
//           } else {
//             console.error(`🚨 Max retries reached for ${user[2]}. Moving to failed queue.`);
//             await failedEmailQueue.add(job.data);
//           }
//           await job.moveToFailed({ message: error.message });
//         }
//       })
//     );

//     // ✅ Clean up completed jobs so they don't re-run
//     await emailQueue.clean(5000, "completed");
//     await emailQueue.clean(5000, "failed");

//   } catch (error) {
//     console.error("⚠️ Error in batch processing:", error.message);
//   } finally {
//     setTimeout(processEmailBatch, BATCH_INTERVAL); // Schedule next batch
//   }
// }

// // Start batch processing when server starts
// setTimeout(processEmailBatch, 5000);

// // Event listeners
// emailQueue.on("completed", (job) => {
//   console.log(`✅ Email job completed for ${job.data.user[2]}`);
// });

// emailQueue.on("failed", (job, err) => {
//   console.error(`❌ Email job failed for ${job.data.user[2]}, Error: ${err.message}`);
// });

// module.exports = emailQueue;








// const Queue = require("bull");
// const emailQueue = new Queue("emailQueue", {
//   redis: { host: "localhost", port: 6379 },
// });
// const { sendEmail, sendEmailOutlook } = require("./emailSender");

// const BATCH_SIZE = 10; // Emails per batch
// const BATCH_INTERVAL = 60 * 1000; // 1 minute interval
// const MAX_RETRIES = 5;

// // 🛠️ Cleanup existing completed jobs every 5 minutes to avoid duplicates
// setInterval(() => {
//   emailQueue.clean(300000, "completed");
//   emailQueue.clean(300000, "failed");
// }, 300000);

// // 📌 Repeatable job that runs every 1 minute
// emailQueue.process(async (job) => {
//   const jobs = await emailQueue.getJobs(["waiting"]); // Fetch only waiting jobs
//   if (jobs.length === 0) return console.log("✅ No pending emails to process.");

//   console.log(`📤 Processing batch of ${Math.min(jobs.length, BATCH_SIZE)} emails`);
//   const batch = jobs.slice(0, BATCH_SIZE);

//   await Promise.allSettled(
//     batch.map(async (job) => {
//       try {
//         const { user, content, subject, emailSender, pass, emailPlatform, retryCount = 0 } = job.data;
//         if (emailPlatform === "Gmail") {
//           await sendEmail(user[2], subject, content, emailSender, pass);
//         } else if (emailPlatform === "Outlook") {
//           await sendEmailOutlook(user[2], subject, content, emailSender, pass);
//         }

//         console.log(`✅ Email sent successfully to ${user[2]}`);
//         await job.remove(); // 🛑 Ensure the job is removed after success
//       } catch (error) {
//         console.error(`❌ Failed to send email to ${job.data.user[2]}: ${error.message}`);

//         if (retryCount < MAX_RETRIES) {
//           const delay = Math.pow(2, retryCount) * 5000; // Exponential backoff (5s, 10s, etc.)
//           console.log(`🔄 Retrying in ${delay / 1000} seconds...`);
//           await emailQueue.add(
//             { ...job.data, retryCount: retryCount + 1 },
//             { delay, removeOnComplete: true }
//           );
//         } else {
//           console.error(`🚨 Max retries reached for ${job.data.user[2]}. Moving to failed queue.`);
//           await failedEmailQueue.add(job.data);
//         }

//         await job.moveToFailed({ message: error.message });
//       }
//     })
//   );
// });

// // 🔁 Create repeatable job that runs every 1 minute
// emailQueue.add({}, { repeat: { every: BATCH_INTERVAL } });

// // Separate queue for failed emails
// const failedEmailQueue = new Queue("failedEmailQueue", {
//   redis: { host: "localhost", port: 6379 },
// });

// // ✅ Remove completed jobs from queue
// emailQueue.on("completed", (job) => {
//   console.log(`✅ Email job completed for ${job.data.user[2]}`);
//   job.remove(); // Ensure successful jobs are deleted
// });

// // ❌ Log failures
// emailQueue.on("failed", (job, err) => {
//   console.error(`❌ Email job failed for ${job.data.user[2]}, Error: ${err.message}`);
// });

// module.exports = emailQueue;


// const Queue = require("bull");
// const emailQueue = new Queue("emailQueue", {
//   redis: { host: "localhost", port: 6379 },
// });
// const { sendEmail, sendEmailOutlook } = require("./emailSender");

// const BATCH_SIZE = 10; // Maximum emails to send per batch
// const BATCH_INTERVAL = 60 * 1000; // 1 minute interval between batches

// async function processEmailBatch() {
//   const jobs = await emailQueue.getWaiting(); // Get all pending jobs

//   if (jobs.length === 0) {
//     return; // No emails to process
//   }

//   console.log(`Processing batch of ${Math.min(jobs.length, BATCH_SIZE)} emails`);

//   const batch = jobs.slice(0, BATCH_SIZE); // Take the first 10 jobs
//   await Promise.allSettled(
//     batch.map(async (job) => {
//       try {
//         const { user, content, subject, emailSender, pass, emailPlatform, retryCount = 0 } = job.data;
//         emailPlatform == "Gmail" ? await sendEmail(user[2], subject, content, emailSender, pass)
//               : emailPlatform == "Outlook" ? await sendEmailOutlook(user[2], subject, content, emailSender, pass)
//                 : ""
//         // await sendEmailOutlook(user[2], subject, content, emailSender, pass);
//         console.log(`Email sent successfully to ${user[2]}`);
//         await job.moveToCompleted(); // Mark as completed
//       } catch (error) {
//         console.error(`Failed to send email to ${job.data.user[2]}: ${error.message}`);

//         if (job.data.retryCount < 5) {
//           const delay = Math.pow(2, retryCount) * 5000; // Exponential backoff (5s, 10s, etc.)
//           console.log(`Retrying in ${delay / 1000} seconds...`);

//           await emailQueue.add(
//             {
//               ...job.data,
//               retryCount: retryCount + 1,
//             },
//             { delay }
//           );
//         } else {
//           console.error(`Max retries reached for ${job.data.user[2]}. Moving to failed queue.`);
//           await failedEmailQueue.add(job.data); // Store permanently failed emails
//         }

//         await job.moveToFailed({ message: error.message });
//       }
//     })
//   );

//   setTimeout(processEmailBatch, BATCH_INTERVAL); // Schedule next batch
// }

// // Start the batch processing loop
// processEmailBatch();

// // Failed Email Queue
// const failedEmailQueue = new Queue("failedEmailQueue", {
//   redis: { host: "localhost", port: 6379 },
// });

// // Event Handlers
// emailQueue.on("completed", (job) => {
//   console.log(`Email job completed for ${job.data.user[2]}`);
// });

// emailQueue.on("failed", (job, err) => {
//   console.error(`Email job failed for ${job.data.user[2]}, Error: ${err.message}`);
// });



// const Queue = require("bull");
// const emailQueue = new Queue("emailQueue", {
//   redis: {
//     host: "localhost",
//     port: 6379,
//   },
// });
// const { sendEmail, sendEmailOutlook } = require("./emailSender");

// emailQueue.process(async (job) => {
//   const { user, content, subject, emailSender, pass, emailPlatform } = job.data;
//   // const subject = "Welcome to Embed App!";
//   try {
//     emailPlatform == "Gmail" ? await sendEmail(user[2], subject, content, emailSender, pass)
//       : emailPlatform == "Outlook" ? await sendEmailOutlook(user[2], subject, content, emailSender, pass)
//         : ""

//   } catch (error) {
//     console.error(`Error sending email to ${user.email}: ${error.message}`);
//     throw error;
//   }
// });

// emailQueue.on("completed", (job, result) => {
//   console.log(`Email job completed for user: ${job.data.user[2]}`);
// });

// emailQueue.on("failed", (job, err) => {
//   console.error(
//     `Email job failed for user: ${job.data.user[2]}, Error: ${err.message}`
//   );
// });

// module.exports = emailQueue;