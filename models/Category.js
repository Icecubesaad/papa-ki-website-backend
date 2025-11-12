const mongoose = require('mongoose');

const categorySchema = new mongoose.Schema({
  name: {
    type: String,
    required: true,
    unique: true,
    trim: true,
    maxlength: 50
  },
  slug: {
    type: String,
    unique: true,
    lowercase: true
  },
  description: {
    type: String,
    trim: true,
    maxlength: 500
  },
  color: {
    type: String,
    default: '#1f5f1f' // Nature is Metal primary green
  },
  icon: {
    type: String,
    default: 'Video' // Lucide icon name
  },
  isActive: {
    type: Boolean,
    default: true
  },
  videoCount: {
    type: Number,
    default: 0
  },
  createdAt: {
    type: Date,
    default: Date.now
  }
}, {
  timestamps: true
});

// Create slug from name before saving
categorySchema.pre('save', function(next) {
  // Always generate slug if name exists and slug is empty or name was modified
  if (this.name && (!this.slug || this.isModified('name') || this.isNew)) {
    this.slug = this.name
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9\s]+/g, '') // Remove special characters except spaces
      .replace(/\s+/g, '-') // Replace spaces with hyphens
      .replace(/-+/g, '-') // Replace multiple hyphens with single hyphen
      .replace(/(^-|-$)/g, ''); // Remove leading/trailing hyphens
    
    // Ensure slug is not empty
    if (!this.slug) {
      this.slug = 'category-' + Date.now();
    }
  }
  next();
});

// Update video count when needed
categorySchema.methods.updateVideoCount = async function() {
  const Video = mongoose.model('Video');
  this.videoCount = await Video.countDocuments({ 
    category: this._id, 
    isActive: true 
  });
  await this.save();
};

module.exports = mongoose.model('Category', categorySchema);
