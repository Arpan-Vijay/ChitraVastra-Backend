// emailServer.js
const Queue = require("bull");
const { sendEmail } = require("./emailSender");

const emailQueue = new Queue("emailQueue", {
  redis: { host: "localhost", port: 6379 },
  limiter: { max: 20, duration: 60 * 1000 }, // 20/min
});

const MAX_ATTEMPTS = 5;

emailQueue.process(async (job) => {
  const { toEmail, subject, html } = job.data;
  try {
    await sendEmail(
      toEmail,
      subject,
      html,
      process.env.EMAIL_USER,
      process.env.EMAIL_PASS
    );
    console.log(`✅ Email sent to ${toEmail}`);
  } catch (err) {
    console.error(`❌ Failed to send email to ${toEmail}: ${err.message}`);
    throw err; // let Bull retry based on attempts/backoff
  }
});

// (Optional) periodic cleanup
async function cleanQueues() {
  try {
    await emailQueue.clean(5 * 60 * 1000, "completed");
    await emailQueue.clean(60 * 60 * 1000, "failed");
    console.log("✅ Cleaned jobs");
  } catch (err) {
    console.error("❌ Error cleaning jobs:", err);
  }
}
setInterval(cleanQueues, 15 * 60 * 1000);

emailQueue.on("completed", (job) => {
  console.log(`✅ Email job completed for ${job.data.toEmail}`);
});
emailQueue.on("failed", (job, err) => {
  console.error(`❌ Email job failed for ${job.data.toEmail}, Error: ${err.message}`);
});

module.exports = { emailQueue, MAX_ATTEMPTS };
