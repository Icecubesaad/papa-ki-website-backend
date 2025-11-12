const express = require('express');
const { body, validationResult, query } = require('express-validator');
const Video = require('../models/Video');
const Category = require('../models/Category');
const { authenticateAdmin } = require('../middleware/auth');
const { 
  upload, 
  uploadVideoToCloudinary, 
  uploadImageToCloudinary,
  deleteVideoFromCloudinary,
  generateThumbnail 
} = require('../config/cloudinary');
const VideoAnalyzer = require('../utils/videoAnalyzer');
const fs = require('fs');
const path = require('path');
const os = require('os');

const router = express.Router();

// Get trending videos (public)
router.get('/trending', async (req, res) => {
  try {
    const limit = parseInt(req.query.limit) || 10;
    
    // Fallback to regular videos if trending algorithm fails
    let trendingVideos;
    try {
      trendingVideos = await Video.getTrending(limit);
    } catch (trendingError) {
      console.warn('Trending algorithm failed, falling back to recent videos:', trendingError);
      trendingVideos = await Video.find({ isActive: true, isPublished: true })
        .populate('category', 'name slug color icon')
        .sort({ uploadedAt: -1 })
        .limit(limit);
    }
    
    res.json({
      videos: trendingVideos,
      message: 'Trending videos fetched successfully'
    });
  } catch (error) {
    console.error('Get trending videos error:', error);
    res.status(500).json({ error: 'Server error while fetching trending videos' });
  }
});

// Get video recommendations (public)
router.get('/:id/recommendations', async (req, res) => {
  try {
    const limit = parseInt(req.query.limit) || 8;
    const recommendations = await Video.getRecommendations(req.params.id, limit);
    
    res.json({
      videos: recommendations,
      message: 'Recommendations fetched successfully'
    });
  } catch (error) {
    console.error('Get recommendations error:', error);
    if (error.name === 'CastError') {
      return res.status(400).json({ error: 'Invalid video ID' });
    }
    res.status(500).json({ error: 'Server error while fetching recommendations' });
  }
});

// Get all videos (public) with filtering and pagination
router.get('/', [
  query('page').optional().isInt({ min: 1 }),
  query('limit').optional().isInt({ min: 1, max: 50 }),
  query('category').optional().isMongoId(),
  query('search').optional().isLength({ min: 1, max: 100 })
], async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ 
        error: 'Invalid query parameters', 
        details: errors.array() 
      });
    }

    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 12;
    const skip = (page - 1) * limit;
    
    // Build filter object
    const filter = { isActive: true, isPublished: true };
    
    if (req.query.category) {
      filter.category = req.query.category;
    }
    
    if (req.query.search) {
      filter.$text = { $search: req.query.search };
    }

    // Get videos with pagination
    const videos = await Video.find(filter)
      .populate('category', 'name slug color icon')
      .sort({ uploadedAt: -1 })
      .skip(skip)
      .limit(limit)
      .select('-cloudinaryPublicId');

    // Get total count for pagination
    const totalVideos = await Video.countDocuments(filter);
    const totalPages = Math.ceil(totalVideos / limit);

    res.json({
      videos,
      pagination: {
        currentPage: page,
        totalPages,
        totalVideos,
        hasNextPage: page < totalPages,
        hasPrevPage: page > 1
      }
    });
  } catch (error) {
    console.error('Get videos error:', error);
    res.status(500).json({ error: 'Server error while fetching videos' });
  }
});

// Get single video by ID (public)
router.get('/:id', async (req, res) => {
  try {
    const video = await Video.findById(req.params.id)
      .populate('category', 'name slug color icon');
    
    if (!video || !video.isActive || !video.isPublished) {
      return res.status(404).json({ error: 'Video not found' });
    }

    // Increment view count
    video.views += 1;
    await video.save();

    res.json(video);
  } catch (error) {
    console.error('Get video error:', error);
    if (error.name === 'CastError') {
      return res.status(400).json({ error: 'Invalid video ID' });
    }
    res.status(500).json({ error: 'Server error while fetching video' });
  }
});

// Upload new video (admin only)
router.post('/', authenticateAdmin, upload.fields([
  { name: 'video', maxCount: 1 },
  { name: 'thumbnail', maxCount: 1 }
]), [
  body('title').trim().isLength({ min: 1, max: 200 }),
  body('description').optional().trim().isLength({ max: 2000 }),
  body('categoryId').isMongoId(),
  body('tags').optional().trim().isLength({ max: 500 }),
  body('isPublished').optional().isBoolean()
], async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ 
        error: 'Invalid input', 
        details: errors.array() 
      });
    }

    if (!req.files || !req.files.video) {
      return res.status(400).json({ error: 'Video file is required' });
    }

    const { title, description, categoryId, tags, isPublished } = req.body;

    // Verify category exists
    const categoryDoc = await Category.findById(categoryId);
    if (!categoryDoc) {
      return res.status(400).json({ error: 'Invalid category' });
    }

    // Analyze video dimensions and quality
    const videoFile = req.files.video[0];
    let videoAnalysis = null;
    
    try {
      // Save video temporarily for analysis
      const tempPath = path.join(os.tmpdir(), `temp_video_${Date.now()}.${videoFile.originalname.split('.').pop()}`);
      fs.writeFileSync(tempPath, videoFile.buffer);
      
      // Analyze video
      videoAnalysis = await VideoAnalyzer.analyzeVideo(tempPath);
      console.log('Video analysis completed:', videoAnalysis);
      
      // Clean up temp file
      fs.unlinkSync(tempPath);
    } catch (analysisError) {
      console.warn('Video analysis failed, using defaults:', analysisError.message);
      // Continue with default values if analysis fails
    }

    // Upload video to Cloudinary
    const uploadResult = await uploadVideoToCloudinary(videoFile.buffer, {
      public_id: `video_${Date.now()}`
    });

    // Handle thumbnail - either uploaded or auto-generated with optimal dimensions
    let thumbnailUrl;
    if (req.files.thumbnail && req.files.thumbnail[0]) {
      // Upload custom thumbnail
      const thumbnailFile = req.files.thumbnail[0];
      const thumbnailResult = await uploadImageToCloudinary(thumbnailFile.buffer, {
        public_id: `thumbnail_${Date.now()}`
      });
      thumbnailUrl = thumbnailResult.secure_url;
    } else {
      // Generate thumbnail from video with optimal dimensions
      const thumbDimensions = videoAnalysis 
        ? VideoAnalyzer.getThumbnailDimensions(
            videoAnalysis.dimensions.width, 
            videoAnalysis.dimensions.height
          )
        : { width: 480, height: 270 };
      
      thumbnailUrl = generateThumbnail(uploadResult.public_id, thumbDimensions);
    }

    // Create video document with analysis data
    const video = new Video({
      title,
      description: description || '',
      category: categoryId,
      videoUrl: uploadResult.secure_url,
      thumbnailUrl,
      cloudinaryPublicId: uploadResult.public_id,
      duration: videoAnalysis?.duration || uploadResult.duration || 0,
      fileSize: videoAnalysis?.fileSize || uploadResult.bytes || 0,
      dimensions: videoAnalysis?.dimensions || {
        width: 0,
        height: 0,
        aspectRatio: "16:9",
        orientation: 'landscape'
      },
      quality: videoAnalysis?.quality || {
        resolution: "720p",
        bitrate: 0,
        fps: 30,
        codec: "h264"
      },
      tags: tags ? tags.split(',').map(tag => tag.trim()).filter(tag => tag) : [],
      isPublished: isPublished === 'true' || isPublished === true
    });

    await video.save();

    // Update category video count
    await categoryDoc.updateVideoCount();

    // Populate category info before sending response
    await video.populate('category', 'name slug color icon');

    res.status(201).json({
      message: 'Video uploaded successfully',
      video
    });
  } catch (error) {
    console.error('Upload video error:', error);
    res.status(500).json({ error: 'Server error during video upload' });
  }
});

// Update video (admin only)
router.put('/:id', authenticateAdmin, [
  body('title').optional().trim().isLength({ min: 1, max: 200 }),
  body('description').optional().trim().isLength({ min: 1, max: 2000 }),
  body('category').optional().isMongoId()
], async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ 
        error: 'Invalid input', 
        details: errors.array() 
      });
    }

    const video = await Video.findById(req.params.id);
    if (!video) {
      return res.status(404).json({ error: 'Video not found' });
    }

    const { title, description, category } = req.body;
    const oldCategory = video.category;

    // Update fields if provided
    if (title !== undefined) video.title = title;
    if (description !== undefined) video.description = description;
    if (category !== undefined) {
      // Verify new category exists
      const categoryDoc = await Category.findById(category);
      if (!categoryDoc) {
        return res.status(400).json({ error: 'Invalid category' });
      }
      video.category = category;
    }

    await video.save();

    // Update video counts for old and new categories if category changed
    if (category && category !== oldCategory.toString()) {
      const oldCategoryDoc = await Category.findById(oldCategory);
      const newCategoryDoc = await Category.findById(category);
      
      if (oldCategoryDoc) await oldCategoryDoc.updateVideoCount();
      if (newCategoryDoc) await newCategoryDoc.updateVideoCount();
    }

    await video.populate('category', 'name slug color icon');

    res.json({
      message: 'Video updated successfully',
      video
    });
  } catch (error) {
    console.error('Update video error:', error);
    if (error.name === 'CastError') {
      return res.status(400).json({ error: 'Invalid video ID' });
    }
    res.status(500).json({ error: 'Server error during video update' });
  }
});

// Delete video (admin only)
router.delete('/:id', authenticateAdmin, async (req, res) => {
  try {
    const video = await Video.findById(req.params.id);
    if (!video) {
      return res.status(404).json({ error: 'Video not found' });
    }

    // Delete from Cloudinary
    await deleteVideoFromCloudinary(video.cloudinaryPublicId);

    // Delete from database
    await Video.findByIdAndDelete(req.params.id);

    // Update category video count
    const category = await Category.findById(video.category);
    if (category) {
      await category.updateVideoCount();
    }

    res.json({ message: 'Video deleted successfully' });
  } catch (error) {
    console.error('Delete video error:', error);
    if (error.name === 'CastError') {
      return res.status(400).json({ error: 'Invalid video ID' });
    }
    res.status(500).json({ error: 'Server error during video deletion' });
  }
});

// Like video (public)
router.post('/:id/like', async (req, res) => {
  try {
    const video = await Video.findById(req.params.id);
    if (!video || !video.isActive || !video.isPublished) {
      return res.status(404).json({ error: 'Video not found' });
    }

    video.likes += 1;
    await video.save();

    res.json({ 
      message: 'Video liked successfully',
      likes: video.likes 
    });
  } catch (error) {
    console.error('Like video error:', error);
    if (error.name === 'CastError') {
      return res.status(400).json({ error: 'Invalid video ID' });
    }
    res.status(500).json({ error: 'Server error while liking video' });
  }
});

// Get admin videos (admin only) - includes inactive videos
router.get('/admin/all', authenticateAdmin, [
  query('page').optional().isInt({ min: 1 }),
  query('limit').optional().isInt({ min: 1, max: 50 })
], async (req, res) => {
  try {
    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 20;
    const skip = (page - 1) * limit;

    const videos = await Video.find()
      .populate('category', 'name slug color icon')
      .sort({ uploadedAt: -1 })
      .skip(skip)
      .limit(limit);

    const totalVideos = await Video.countDocuments();
    const totalPages = Math.ceil(totalVideos / limit);

    res.json({
      videos,
      pagination: {
        currentPage: page,
        totalPages,
        totalVideos,
        hasNextPage: page < totalPages,
        hasPrevPage: page > 1
      }
    });
  } catch (error) {
    console.error('Get admin videos error:', error);
    res.status(500).json({ error: 'Server error while fetching admin videos' });
  }
});

module.exports = router;
