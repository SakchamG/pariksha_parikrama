const admin = require("firebase-admin");
const path = require("path");
const fs = require("fs");

const keyPath = path.join(__dirname, "serviceAccountKey.json");

if (!fs.existsSync(keyPath)) {
  console.error("Error: serviceAccountKey.json not found in firebase-admin-reset folder!");
  console.error("Please place your downloaded serviceAccountKey.json file into:", keyPath);
  process.exit(1);
}

const serviceAccount = require(keyPath);

admin.initializeApp({
  credential: admin.credential.cert(serviceAccount)
});

async function resetPassword() {
  const targetEmail = process.env.ADMIN_EMAIL || "admin1@gmail.com";
  const newPassword = process.env.NEW_PASSWORD;

  if (!newPassword) {
    console.error("Error: NEW_PASSWORD environment variable is not set!");
    console.error('Example: $env:NEW_PASSWORD="YourNewStrongPassword123!"');
    process.exit(1);
  }

  try {
    console.log(`Searching for user with email: ${targetEmail}...`);
    const user = await admin.auth().getUserByEmail(targetEmail);

    await admin.auth().updateUser(user.uid, {
      password: newPassword
    });

    console.log("Admin password updated successfully!");
  } catch (error) {
    console.error("Error:", error.message);
  }
}

resetPassword();

