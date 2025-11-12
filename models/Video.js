const mongoose = require('mongoose');

const videoSchema = new mongoose.Schema({
  title: {
    type: String,
    required: true,
    trim: true,
    maxlength: 200
  },
  description: {
    type: String,
    trim: true,
    maxlength: 2000,
    default: ''
  },
  category: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Category',
    required: true
  },
  videoUrl: {
    type: String,
    required: true
  },
  thumbnailUrl: {
    type: String,
    required: true
  },
  cloudinaryPublicId: {
    type: String,
    required: true
  },
  duration: {
    type: Number, // in seconds
    default: 0
  },
  fileSize: {
    type: Number, // in bytes
    default: 0
  },
  dimensions: {
    width: {
      type: Number,
      default: 0
    },
    height: {
      type: Number,
      default: 0
    },
    aspectRatio: {
      type: String, // e.g., "16:9", "4:3", "1:1"
      default: "16:9"
    },
    orientation: {
      type: String,
      enum: ['landscape', 'portrait', 'square'],
      default: 'landscape'
    }
  },
  quality: {
    resolution: {
      type: String, // e.g., "1080p", "720p", "480p"
      default: "720p"
    },
    bitrate: {
      type: Number, // in kbps
      default: 0
    },
    fps: {
      type: Number, // frames per second
      default: 30
    },
    codec: {
      type: String,
      default: "h264"
    }
  },
  views: {
    type: Number,
    default: 0
  },
  likes: {
    type: Number,
    default: 0
  },
  tags: [{
    type: String,
    trim: true,
    maxlength: 50
  }],
  isPublished: {
    type: Boolean,
    default: true
  },
  isActive: {
    type: Boolean,
    default: true
  },
  uploadedAt: {
    type: Date,
    default: Date.now
  },
  updatedAt: {
    type: Date,
    default: Date.now
  }
}, {
  timestamps: true
});

// Index for better query performance
videoSchema.index({ category: 1, isActive: 1, uploadedAt: -1 });
videoSchema.index({ title: 'text', description: 'text' });

// Update the updatedAt field before saving
videoSchema.pre('save', function(next) {
  this.updatedAt = Date.now();
  next();
});

// Virtual for formatted upload date
videoSchema.virtual('formattedUploadDate').get(function() {
  return this.uploadedAt.toLocaleDateString();
});

// Virtual for formatted duration
videoSchema.virtual('formattedDuration').get(function() {
  const minutes = Math.floor(this.duration / 60);
  const seconds = this.duration % 60;
  return `${minutes}:${seconds.toString().padStart(2, '0')}`;
});

// Virtual for trending score calculation
videoSchema.virtual('trendingScore').get(function() {
  const now = new Date();
  const uploadTime = new Date(this.uploadedAt);
  const hoursOld = (now - uploadTime) / (1000 * 60 * 60);
  
  // Trending score based on views, likes, and recency
  // More recent videos get higher weight
  const recencyWeight = Math.max(0, 168 - hoursOld) / 168; // 7 days decay
  const viewsWeight = Math.log(this.views + 1);
  const likesWeight = Math.log(this.likes + 1) * 2;
  
  return (viewsWeight + likesWeight) * (1 + recencyWeight);
});

// Static method to get recommended videos based on a video
videoSchema.statics.getRecommendations = function(videoId, limit = 8) {
  return this.aggregate([
    // Get the source video to understand its characteristics
    {
      $match: { _id: new mongoose.Types.ObjectId(videoId) }
    },
    {
      $lookup: {
        from: 'videos',
        let: { 
          sourceCategory: '$category',
          sourceTags: '$tags',
          sourceViews: '$views',
          sourceLikes: '$likes'
        },
        pipeline: [
          {
            $match: {
              $expr: {
                $and: [
                  { $ne: ['$_id', new mongoose.Types.ObjectId(videoId)] }, // Exclude source video
                  { $eq: ['$isActive', true] },
                  { $eq: ['$isPublished', true] }
                ]
              }
            }
          },
          {
            $addFields: {
              // Calculate recommendation score
              recommendationScore: {
                $add: [
                  // Same category gets high score
                  { $cond: [{ $eq: ['$category', '$$sourceCategory'] }, 50, 0] },
                  // Similar view count gets medium score
                  {
                    $cond: [
                      {
                        $and: [
                          { $gte: ['$views', { $multiply: ['$$sourceViews', 0.5] }] },
                          { $lte: ['$views', { $multiply: ['$$sourceViews', 2] }] }
                        ]
                      },
                      20,
                      0
                    ]
                  },
                  // Similar like count gets medium score
                  {
                    $cond: [
                      {
                        $and: [
                          { $gte: ['$likes', { $multiply: ['$$sourceLikes', 0.5] }] },
                          { $lte: ['$likes', { $multiply: ['$$sourceLikes', 2] }] }
                        ]
                      },
                      15,
                      0
                    ]
                  },
                  // Recent videos get bonus
                  {
                    $cond: [
                      {
                        $gte: [
                          '$uploadedAt',
                          new Date(Date.now() - 30 * 24 * 60 * 60 * 1000) // Last 30 days
                        ]
                      },
                      10,
                      0
                    ]
                  },
                  // Random factor for diversity
                  { $multiply: [{ $rand: {} }, 5] }
                ]
              }
            }
          },
          { $sort: { recommendationScore: -1 } },
          { $limit: limit },
          {
            $lookup: {
              from: 'categories',
              localField: 'category',
              foreignField: '_id',
              as: 'category'
            }
          },
          { $unwind: '$category' }
        ],
        as: 'recommendations'
      }
    },
    {
      $project: {
        recommendations: 1
      }
    },
    {
      $unwind: '$recommendations'
    },
    {
      $replaceRoot: { newRoot: '$recommendations' }
    }
  ]);
};

// Static method to get trending videos
videoSchema.statics.getTrending = function(limit = 10) {
  return this.aggregate([
    {
      $match: {
        isActive: true,
        isPublished: true,
        uploadedAt: {
          $gte: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000) // Last 30 days
        }
      }
    },
    {
      $addFields: {
        trendingScore: {
          $multiply: [
            {
              $add: [
                { $ln: { $add: ['$views', 1] } },
                { $multiply: [{ $ln: { $add: ['$likes', 1] } }, 2] }
              ]
            },
            {
              $add: [
                1,
                {
                  $divide: [
                    {
                      $max: [
                        0,
                        {
                          $subtract: [
                            168, // 7 days in hours
                            {
                              $divide: [
                                { $subtract: [new Date(), '$uploadedAt'] },
                                3600000 // milliseconds to hours
                              ]
                            }
                          ]
                        }
                      ]
                    },
                    168
                  ]
                }
              ]
            }
          ]
        }
      }
    },
    { $sort: { trendingScore: -1 } },
    { $limit: limit },
    {
      $lookup: {
        from: 'categories',
        localField: 'category',
        foreignField: '_id',
        as: 'category'
      }
    },
    { $unwind: '$category' }
  ]);
};

module.exports = mongoose.model('Video', videoSchema);
