const ffmpeg = require('fluent-ffmpeg');
const path = require('path');

class VideoAnalyzer {
  /**
   * Analyze video file and extract metadata
   * @param {string} videoPath - Path to video file
   * @returns {Promise<Object>} Video metadata
   */
  static async analyzeVideo(videoPath) {
    return new Promise((resolve, reject) => {
      ffmpeg.ffprobe(videoPath, (err, metadata) => {
        if (err) {
          console.error('FFprobe error:', err);
          reject(err);
          return;
        }

        try {
          const videoStream = metadata.streams.find(stream => stream.codec_type === 'video');
          const audioStream = metadata.streams.find(stream => stream.codec_type === 'audio');

          if (!videoStream) {
            reject(new Error('No video stream found'));
            return;
          }

          const analysis = this.extractVideoMetadata(videoStream, audioStream, metadata.format);
          resolve(analysis);
        } catch (error) {
          reject(error);
        }
      });
    });
  }

  /**
   * Extract and process video metadata
   */
  static extractVideoMetadata(videoStream, audioStream, format) {
    const width = videoStream.width || 0;
    const height = videoStream.height || 0;
    const duration = parseFloat(format.duration) || 0;
    const fileSize = parseInt(format.size) || 0;
    const bitrate = parseInt(format.bit_rate) || 0;

    // Calculate aspect ratio
    const aspectRatio = this.calculateAspectRatio(width, height);
    
    // Determine orientation
    const orientation = this.determineOrientation(width, height);
    
    // Determine resolution category
    const resolution = this.categorizeResolution(width, height);
    
    // Extract frame rate
    const fps = this.extractFrameRate(videoStream);
    
    // Get codec information
    const codec = videoStream.codec_name || 'unknown';

    return {
      dimensions: {
        width,
        height,
        aspectRatio,
        orientation
      },
      quality: {
        resolution,
        bitrate: Math.round(bitrate / 1000), // Convert to kbps
        fps,
        codec
      },
      duration: Math.round(duration),
      fileSize,
      metadata: {
        hasAudio: !!audioStream,
        audioCodec: audioStream?.codec_name || null,
        audioBitrate: audioStream ? Math.round(parseInt(audioStream.bit_rate || 0) / 1000) : 0,
        colorSpace: videoStream.color_space || 'unknown',
        pixelFormat: videoStream.pix_fmt || 'unknown'
      }
    };
  }

  /**
   * Calculate aspect ratio as string (e.g., "16:9")
   */
  static calculateAspectRatio(width, height) {
    if (!width || !height) return "16:9";
    
    const gcd = this.greatestCommonDivisor(width, height);
    const ratioW = width / gcd;
    const ratioH = height / gcd;
    
    // Common aspect ratios
    const commonRatios = {
      "16:9": [16, 9],
      "4:3": [4, 3],
      "1:1": [1, 1],
      "21:9": [21, 9],
      "9:16": [9, 16], // Vertical/mobile
      "3:4": [3, 4]    // Vertical
    };
    
    // Check if it matches common ratios (with some tolerance)
    for (const [ratio, [w, h]] of Object.entries(commonRatios)) {
      if (Math.abs(ratioW/ratioH - w/h) < 0.1) {
        return ratio;
      }
    }
    
    return `${ratioW}:${ratioH}`;
  }

  /**
   * Determine video orientation
   */
  static determineOrientation(width, height) {
    if (!width || !height) return 'landscape';
    
    const ratio = width / height;
    
    if (ratio > 1.1) return 'landscape';
    if (ratio < 0.9) return 'portrait';
    return 'square';
  }

  /**
   * Categorize resolution
   */
  static categorizeResolution(width, height) {
    if (!width || !height) return '720p';
    
    const pixels = width * height;
    
    if (pixels >= 3840 * 2160 * 0.8) return '4K';      // 4K UHD
    if (pixels >= 2560 * 1440 * 0.8) return '1440p';  // QHD
    if (pixels >= 1920 * 1080 * 0.8) return '1080p';  // Full HD
    if (pixels >= 1280 * 720 * 0.8) return '720p';    // HD
    if (pixels >= 854 * 480 * 0.8) return '480p';     // SD
    return '360p'; // Low quality
  }

  /**
   * Extract frame rate
   */
  static extractFrameRate(videoStream) {
    if (videoStream.r_frame_rate) {
      const [num, den] = videoStream.r_frame_rate.split('/').map(Number);
      return Math.round(num / den);
    }
    if (videoStream.avg_frame_rate) {
      const [num, den] = videoStream.avg_frame_rate.split('/').map(Number);
      return Math.round(num / den);
    }
    return 30; // Default
  }

  /**
   * Calculate greatest common divisor
   */
  static greatestCommonDivisor(a, b) {
    return b === 0 ? a : this.greatestCommonDivisor(b, a % b);
  }

  /**
   * Generate optimized thumbnail dimensions based on video aspect ratio
   */
  static getThumbnailDimensions(videoWidth, videoHeight, maxWidth = 480) {
    if (!videoWidth || !videoHeight) {
      return { width: 480, height: 270 }; // Default 16:9
    }

    const aspectRatio = videoWidth / videoHeight;
    const width = Math.min(maxWidth, videoWidth);
    const height = Math.round(width / aspectRatio);

    return { width, height };
  }

  /**
   * Determine optimal player dimensions for different screen sizes
   */
  static getPlayerDimensions(videoWidth, videoHeight, containerWidth) {
    if (!videoWidth || !videoHeight) {
      return { width: containerWidth, height: Math.round(containerWidth * 9/16) };
    }

    const aspectRatio = videoWidth / videoHeight;
    const width = Math.min(containerWidth, videoWidth);
    const height = Math.round(width / aspectRatio);

    return { width, height };
  }

  /**
   * Check if video needs transcoding based on dimensions and quality
   */
  static needsTranscoding(analysis) {
    const { dimensions, quality, fileSize } = analysis;
    
    // Check if resolution is too high for web
    if (dimensions.width > 1920 || dimensions.height > 1080) {
      return { needed: true, reason: 'Resolution too high for web delivery' };
    }
    
    // Check if bitrate is too high
    if (quality.bitrate > 8000) { // 8 Mbps
      return { needed: true, reason: 'Bitrate too high for streaming' };
    }
    
    // Check if codec is not web-friendly
    if (!['h264', 'h265', 'vp9', 'av1'].includes(quality.codec)) {
      return { needed: true, reason: 'Codec not web-friendly' };
    }
    
    // Check file size vs duration ratio
    const sizePerSecond = fileSize / analysis.duration;
    if (sizePerSecond > 1000000) { // 1MB per second
      return { needed: true, reason: 'File size too large for duration' };
    }
    
    return { needed: false, reason: 'Video is web-optimized' };
  }
}

module.exports = VideoAnalyzer;
