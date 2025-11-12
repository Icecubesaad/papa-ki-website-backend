const mongoose = require('mongoose');
const Admin = require('../models/Admin');
require('dotenv').config();

async function setupAdmin() {
  try {
    // Connect to MongoDB
    await mongoose.connect(process.env.MONGODB_URI);
    console.log('✅ Connected to MongoDB');

    // Check if admin already exists
    const adminCount = await Admin.countDocuments();
    if (adminCount > 0) {
      console.log('❌ Admin user already exists');
      process.exit(0);
    }

    // Create admin user
    const adminData = {
      email: process.env.ADMIN_EMAIL || 'admin@natureismetal.com',
      password: process.env.ADMIN_PASSWORD || 'admin123456',
      name: 'Admin User'
    };

    const admin = new Admin(adminData);
    await admin.save();

    console.log('✅ Admin user created successfully');
    console.log(`📧 Email: ${adminData.email}`);
    console.log(`🔑 Password: ${adminData.password}`);
    console.log('⚠️  Please change the password after first login');

  } catch (error) {
    console.error('❌ Error setting up admin:', error);
  } finally {
    await mongoose.disconnect();
    process.exit(0);
  }
}

setupAdmin();
