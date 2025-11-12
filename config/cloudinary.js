const cloudinary = require('cloudinary').v2;
const multer = require('multer');

// Configure Cloudinary
cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET
});

// Configure multer for memory storage
const storage = multer.memoryStorage();

const fileFilter = (req, file, cb) => {
  // Allow video files and image files (for thumbnails)
  if (file.mimetype.startsWith('video/') || file.mimetype.startsWith('image/')) {
    cb(null, true);
  } else {
    cb(new Error('Only video and image files are allowed!'), false);
  }
};

const upload = multer({
  storage: storage,
  fileFilter: fileFilter,
  limits: {
    fileSize: 500 * 1024 * 1024 // 500MB limit for videos
  }
});

// Upload video to Cloudinary
const uploadVideoToCloudinary = (buffer, options = {}) => {
  return new Promise((resolve, reject) => {
    const uploadOptions = {
      resource_type: 'video',
      folder: 'nature-is-metal/videos',
      use_filename: true,
      unique_filename: true,
      overwrite: false,
      quality: 'auto',
      format: 'mp4',
      ...options
    };

    const uploadStream = cloudinary.uploader.upload_stream(
      uploadOptions,
      (error, result) => {
        if (error) {
          reject(error);
        } else {
          resolve(result);
        }
      }
    );

    uploadStream.end(buffer);
  });
};

// Delete video from Cloudinary
const deleteVideoFromCloudinary = (publicId) => {
  return cloudinary.uploader.destroy(publicId, { resource_type: 'video' });
};

// Upload image to Cloudinary
const uploadImageToCloudinary = (buffer, options = {}) => {
  return new Promise((resolve, reject) => {
    const uploadOptions = {
      resource_type: 'image',
      folder: 'nature-is-metal/thumbnails',
      use_filename: true,
      unique_filename: true,
      overwrite: false,
      quality: 'auto',
      format: 'jpg',
      transformation: [
        { width: 640, height: 360, crop: 'fill', quality: 'auto' }
      ],
      ...options
    };

    const uploadStream = cloudinary.uploader.upload_stream(
      uploadOptions,
      (error, result) => {
        if (error) {
          reject(error);
        } else {
          resolve(result);
        }
      }
    );

    uploadStream.end(buffer);
  });
};

// Generate video thumbnail
const generateThumbnail = (publicId) => {
  return cloudinary.url(publicId, {
    resource_type: 'video',
    format: 'jpg',
    transformation: [
      { width: 640, height: 360, crop: 'fill', quality: 'auto' },
      { start_offset: '10%' } // Take thumbnail at 10% of video duration
    ]
  });
};

module.exports = {
  cloudinary,
  upload,
  uploadVideoToCloudinary,
  uploadImageToCloudinary,
  deleteVideoFromCloudinary,
  generateThumbnail
};
