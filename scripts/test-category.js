const mongoose = require('mongoose');
const Category = require('../models/Category');
require('dotenv').config();

async function testCategoryCreation() {
  try {
    // Connect to MongoDB
    await mongoose.connect(process.env.MONGODB_URI);
    console.log('✅ Connected to MongoDB');

    // Test category data
    const testCategories = [
      {
        name: 'Wildlife Predators',
        description: 'Fierce predators in their natural habitat'
      },
      {
        name: 'Ocean Life',
        description: 'Amazing creatures from the depths of the ocean'
      },
      {
        name: 'Survival Stories',
        description: 'Incredible survival moments in nature'
      }
    ];

    console.log('🧪 Testing category creation...');

    for (const categoryData of testCategories) {
      try {
        // Check if category already exists
        const existing = await Category.findOne({ name: categoryData.name });
        if (existing) {
          console.log(`⚠️  Category "${categoryData.name}" already exists, skipping...`);
          continue;
        }

        const category = new Category(categoryData);
        await category.save();
        
        console.log(`✅ Created category: "${category.name}" with slug: "${category.slug}"`);
      } catch (error) {
        console.error(`❌ Failed to create category "${categoryData.name}":`, error.message);
      }
    }

    // List all categories
    console.log('\n📋 All categories:');
    const allCategories = await Category.find();
    allCategories.forEach(cat => {
      console.log(`  - ${cat.name} (${cat.slug}) - Active: ${cat.isActive}`);
    });

  } catch (error) {
    console.error('❌ Test failed:', error);
  } finally {
    await mongoose.disconnect();
    console.log('\n🔌 Disconnected from MongoDB');
    process.exit(0);
  }
}

testCategoryCreation();
