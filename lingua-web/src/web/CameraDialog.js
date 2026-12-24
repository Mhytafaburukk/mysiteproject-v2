// Takes a picture with the webcam.
import React, { useEffect, useRef, useState } from 'react';
import { Button, Dialog, useText } from './ui';

export default function CameraDialog({ open, onClose, onPhoto }) {
  const { t, L } = useText();
  const video = useRef(null);
  const [state, setState] = useState('wait');
  useEffect(() => {
    if (!open) return undefined;
    let stream;
    let gone = false;
    setState('wait');
    (navigator.mediaDevices?.getUserMedia({ video: { width: { ideal: 1280 } } }) || Promise.reject(new Error('no camera')))
      .then((s) => {
        stream = s;
        if (gone) { s.getTracks().forEach((track) => track.stop()); return; }
        video.current.srcObject = s;
        setState('on');
      })
      .catch(() => !gone && setState('none'));
    return () => { gone = true; stream?.getTracks().forEach((track) => track.stop()); };
  }, [open]);
  const take = () => {
    const canvas = document.createElement('canvas');
    canvas.width = video.current.videoWidth;
    canvas.height = video.current.videoHeight;
    canvas.getContext('2d').drawImage(video.current, 0, 0);
    canvas.toBlob((blob) => { onClose(); if (blob) onPhoto(blob); }, 'image/jpeg', 0.92);
  };
  return (
    <Dialog open={open} onClose={onClose} title={t('takePhotoBtn')} width={680} footer={<><Button onClick={onClose}>{t('cancelBtn')}</Button><Button kind="primary" icon="camera-outline" disabled={state !== 'on'} onClick={take}>{L('Çek', 'Take photo')}</Button></>}>
      {state === 'none' ? <div className="note warn">{L('Kameraya erişilemedi. Tarayıcının kamera iznini kontrol et veya bilgisayarından bir fotoğraf seç.', 'The camera is not available. Check the browser permission or choose a photo from this computer.')}</div>
        : <video ref={video} className="camera" autoPlay playsInline muted />}
    </Dialog>
  );
}
