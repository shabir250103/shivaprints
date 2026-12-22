import { Box, Button, Dialog, DialogActions, DialogContent, DialogTitle, IconButton, Typography } from '@mui/material'
import CloseRounded from '@mui/icons-material/CloseRounded'
import OpenInNewRounded from '@mui/icons-material/OpenInNewRounded'

export function ImagePreviewDialog({
  open,
  src,
  title,
  onClose,
}: {
  open: boolean
  src: string
  title?: string
  onClose: () => void
}) {
  if (!open || !src) return null

  return (
    <Dialog open={open} onClose={onClose} maxWidth="md" fullWidth>
      <DialogTitle sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', pr: 1.5 }}>
        <Typography variant="h6" fontWeight={750} noWrap sx={{ pr: 2 }}>
          {title || 'Preview Image'}
        </Typography>
        <IconButton size="small" onClick={onClose} aria-label="Close image preview">
          <CloseRounded />
        </IconButton>
      </DialogTitle>
      <DialogContent dividers sx={{ display: 'flex', justifyContent: 'center', alignItems: 'center', bgcolor: '#0f172a', p: 2 }}>
        <Box
          component="img"
          src={src}
          alt={title || 'Preview image'}
          sx={{
            maxWidth: '100%',
            maxHeight: '72vh',
            objectFit: 'contain',
            borderRadius: 1,
          }}
        />
      </DialogContent>
      <DialogActions sx={{ px: 2.5, py: 1.5 }}>
        <Button
          component="a"
          href={src}
          target="_blank"
          rel="noopener noreferrer"
          startIcon={<OpenInNewRounded />}
        >
          Open in New Tab
        </Button>
        <Button variant="contained" onClick={onClose}>Close</Button>
      </DialogActions>
    </Dialog>
  )
}
