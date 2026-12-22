import { useEffect, useState } from 'react'
import { Box, Button, Typography } from '@mui/material'
import CloudUploadRounded from '@mui/icons-material/CloudUploadRounded'
import DeleteOutlineRounded from '@mui/icons-material/DeleteOutlineRounded'
import ZoomInRounded from '@mui/icons-material/ZoomInRounded'
import ImageNotSupportedOutlined from '@mui/icons-material/ImageNotSupportedOutlined'
import { resolveMediaUrl } from '../api/client'
import { ImagePreviewDialog } from './ImagePreviewDialog'

export function PreviewImageField({
  existingUrl,
  value,
  onChange,
  title = 'Preview Image',
}: {
  existingUrl?: string | null
  value: File | null | undefined
  onChange: (next: File | null) => void
  title?: string
}) {
  const [objectUrl, setObjectUrl] = useState('')
  const [lightboxOpen, setLightboxOpen] = useState(false)

  useEffect(() => {
    if (value instanceof File) {
      const url = URL.createObjectURL(value)
      setObjectUrl(url)
      return () => URL.revokeObjectURL(url)
    }
    setObjectUrl('')
    return undefined
  }, [value])

  const displayUrl = value instanceof File
    ? objectUrl
    : value === null
      ? ''
      : resolveMediaUrl(existingUrl || '')

  return (
    <>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 2, flexWrap: 'wrap', gridColumn: '1 / -1' }}>
        {displayUrl ? (
          <Box
            onClick={() => setLightboxOpen(true)}
            sx={{
              position: 'relative',
              width: 76,
              height: 76,
              borderRadius: 2,
              overflow: 'hidden',
              border: '1px solid',
              borderColor: 'divider',
              cursor: 'pointer',
              flexShrink: 0,
              '&:hover .preview-zoom': { opacity: 1 },
            }}
          >
            <Box
              component="img"
              src={displayUrl}
              alt={title}
              sx={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
            />
            <Box
              className="preview-zoom"
              sx={{
                position: 'absolute',
                inset: 0,
                bgcolor: 'rgba(15, 23, 42, 0.45)',
                color: '#fff',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                opacity: 0,
                transition: 'opacity 0.15s ease',
              }}
            >
              <ZoomInRounded fontSize="small" />
            </Box>
          </Box>
        ) : (
          <Box
            sx={{
              width: 76,
              height: 76,
              borderRadius: 2,
              border: '1px dashed',
              borderColor: 'divider',
              bgcolor: '#f8fafc',
              color: 'text.disabled',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
            }}
          >
            <ImageNotSupportedOutlined />
          </Box>
        )}

        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 0.75 }}>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
            <Button
              component="label"
              variant="outlined"
              size="small"
              startIcon={<CloudUploadRounded />}
            >
              {displayUrl ? 'Change Preview Image' : 'Upload Preview Image'}
              <input
                type="file"
                hidden
                accept="image/*"
                onChange={(event) => {
                  const file = event.target.files?.[0]
                  if (file) onChange(file)
                  event.target.value = ''
                }}
              />
            </Button>
            {displayUrl && (
              <Button
                type="button"
                variant="text"
                color="error"
                size="small"
                startIcon={<DeleteOutlineRounded />}
                onClick={() => onChange(null)}
              >
                Remove
              </Button>
            )}
          </Box>
          <Typography variant="caption" color="text.secondary">
            {value instanceof File
              ? `Selected: ${value.name}`
              : displayUrl
                ? 'Click the thumbnail to view full size.'
                : 'Optional JPG or PNG preview image (max 10 MB).'}
          </Typography>
        </Box>
      </Box>

      <ImagePreviewDialog
        open={lightboxOpen}
        src={displayUrl}
        title={title}
        onClose={() => setLightboxOpen(false)}
      />
    </>
  )
}
