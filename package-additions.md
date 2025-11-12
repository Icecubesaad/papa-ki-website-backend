# Required Package Installations

To enable video dimension analysis, you need to install the following packages:

## Backend Dependencies

```bash
cd backend
npm install fluent-ffmpeg
```

## System Dependencies

### Windows:
1. Download FFmpeg from https://ffmpeg.org/download.html
2. Extract to C:\ffmpeg
3. Add C:\ffmpeg\bin to your PATH environment variable

### macOS:
```bash
brew install ffmpeg
```

### Linux (Ubuntu/Debian):
```bash
sudo apt update
sudo apt install ffmpeg
```

## Environment Variables

Add to your `.env` file:

```env
# FFmpeg path (optional, if not in PATH)
FFMPEG_PATH=/path/to/ffmpeg

# Video processing settings
MAX_VIDEO_SIZE=100MB
SUPPORTED_VIDEO_FORMATS=mp4,avi,mov,mkv,webm
DEFAULT_VIDEO_QUALITY=720p
```

## Usage Notes

- Video analysis happens during upload
- Analysis includes: dimensions, aspect ratio, bitrate, fps, codec
- Thumbnails are generated with optimal dimensions
- Failed analysis falls back to default values
- All video metadata is stored in the database for optimization
