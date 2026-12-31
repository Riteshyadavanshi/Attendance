'use client';

import { CheckCircle2, XCircle } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';

import { HowTo } from '@/components/layout/howto';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Modal } from '@/components/ui/modal';
import { Spinner } from '@/components/ui/spinner';
import { useToast } from '@/hooks/use-toast';
import { useLiveFaceValidation } from '@/hooks/useFaceLandmarker';
import { useGeolocation } from '@/hooks/useGeolocation';
import { useWebcam } from '@/hooks/useWebcam';
import { attendanceApi, officeLocationApi, type OfficeLocation } from '@/lib/api';
import { isInsideGeofence } from '@/lib/geofence';

export function CheckInPanel({ mode }: { mode: 'in' | 'out' }) {
  const router = useRouter();
  const { videoRef, ready, error: camError, start, captureBase64 } = useWebcam();
  const { coords, loading: locLoading, error: locError, getCurrentLocation } = useGeolocation();
  const toast = useToast();
  const [preview, setPreview] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [geofence, setGeofence] = useState<OfficeLocation | null>(null);
  const [result, setResult] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const { detectorError, hint, validateNow } = useLiveFaceValidation(videoRef, 'presence', ready && !preview);

  useEffect(() => {
    start();
  }, [start]);

  // With several offices, the one that applies depends on where the person stands.
  useEffect(() => {
    if (!coords) return;
    let active = true;
    officeLocationApi
      .current(coords.latitude, coords.longitude)
      .then((office) => active && setGeofence(office))
      .catch(() => active && setGeofence(null));
    return () => {
      active = false;
    };
  }, [coords]);

  useEffect(() => {
    if (result?.type !== 'success') return;
    const timer = setTimeout(() => router.replace('/'), 2000);
    return () => clearTimeout(timer);
  }, [result, router]);

  const closeResult = () => {
    if (result?.type === 'success') router.replace('/');
    else setResult(null);
  };

  const insideGeofence =
    coords && geofence
      ? isInsideGeofence(
          coords.latitude,
          coords.longitude,
          geofence.latitude,
          geofence.longitude,
          geofence.radius_meters,
        )
      : null;

  const onCapture = () => {
    if (preview) {
      setPreview(null);
      return;
    }
    const err = validateNow();
    if (err) {
      toast.warning(err);
      return;
    }
    const b64 = captureBase64();
    if (b64) setPreview(b64);
  };

  const onSubmit = async () => {
    if (!preview) {
      const err = validateNow();
      if (err) {
        toast.warning(err);
        return;
      }
    }
    const faceImage = preview ?? captureBase64();
    if (!faceImage) {
      toast.warning('Capture your face first.');
      return;
    }
    let location = coords;
    if (!location) {
      try {
        location = await getCurrentLocation();
      } catch {
        toast.warning('Enable location for geofenced check-in.');
        return;
      }
    }
    setSubmitting(true);
    try {
      const payload = {
        face_image: faceImage,
        latitude: location.latitude,
        longitude: location.longitude,
        accuracy: location.accuracy ?? undefined,
        device_info: { screen: 'WebCheckIn' },
      };
      if (mode === 'in') await attendanceApi.checkIn(payload);
      else await attendanceApi.checkOut(payload);
      const msg = mode === 'in' ? 'Checked in successfully!' : 'Checked out successfully!';
      toast.success(msg);
      setResult({ type: 'success', message: msg });
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Request failed';
      toast.error(msg);
      setResult({ type: 'error', message: msg });
    } finally {
      setSubmitting(false);
    }
  };

  const canSubmit = insideGeofence !== false && !submitting;

  return (
    <>
      <HowTo
        steps={[
          'Allow camera and location when the phone asks.',
          'Look at the camera and tap Capture face.',
          mode === 'in' ? 'Tap Confirm check in.' : 'Tap Confirm check out.',
        ]}
      />
      <Modal
        open={!!result}
        onClose={closeResult}
        title={result?.type === 'success' ? 'Success' : 'Failed'}
        description={result?.message}
      >
        <div className="flex flex-col items-center gap-4 py-2">
          {result?.type === 'success' ? (
            <CheckCircle2 className="h-14 w-14 text-success" />
          ) : (
            <XCircle className="h-14 w-14 text-destructive" />
          )}
          <Button onClick={closeResult} className="w-full">
            {result?.type === 'success' ? 'Go to home' : 'OK'}
          </Button>
        </div>
      </Modal>

      <Card>
        <CardContent className="flex flex-col gap-4">
        <div className="overflow-hidden rounded-lg bg-foreground">
          {preview ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={`data:image/jpeg;base64,${preview}`}
              alt="Captured face"
              className="h-64 w-full object-cover transform-[scaleX(-1)]"
            />
          ) : (
            <video ref={videoRef} className="h-64 w-full object-cover transform-[scaleX(-1)]" playsInline muted />
          )}
        </div>

        <div className="flex flex-col gap-1.5">
          {!ready && !camError && <p className="text-sm text-muted-foreground">Starting camera…</p>}
          {camError && <p className="text-sm font-medium text-warning">{camError}</p>}
          {ready && !camError && !preview && (
            <p className={`text-sm font-medium ${hint ? 'text-warning' : 'text-success'}`}>
              {hint ?? 'Face detected — ready to capture.'}
            </p>
          )}
          {detectorError && (
            <p className="text-xs text-muted-foreground">
              Face check unavailable — capturing without validation.
            </p>
          )}
          {geofence && <p className="text-xs text-muted-foreground">Office: {geofence.name}</p>}
          {insideGeofence === false && geofence && (
            <p className="text-xs font-medium text-warning">
              You are outside the office area. Move closer to {geofence.name} to{' '}
              {mode === 'in' ? 'check in' : 'check out'}.
            </p>
          )}
          {insideGeofence === true && (
            <p className="text-xs font-medium text-success">You are at the office location.</p>
          )}
          {!geofence && coords && (
            <p className="text-xs text-muted-foreground">Verifying your location…</p>
          )}
          {coords?.accuracy != null && coords.accuracy > 50 && insideGeofence !== true && (
            <p className="text-xs text-warning">Location signal is weak. Try near a window, then refresh.</p>
          )}
          {locError && <p className="text-xs text-warning">{locError}</p>}
        </div>

        <div className="flex flex-wrap gap-2 pt-1">
          {camError && (
            <Button variant="outline" onClick={() => start()}>
              Retry camera
            </Button>
          )}
          <Button variant="outline" onClick={() => getCurrentLocation()} disabled={locLoading}>
            Refresh GPS
          </Button>
          <Button
            variant="secondary"
            onClick={onCapture}
            disabled={!ready || (!preview && !!hint)}
          >
            {preview ? 'Retake face' : 'Capture face'}
          </Button>
          <Button
            variant={mode === 'out' ? 'destructive' : 'default'}
            onClick={onSubmit}
            disabled={!canSubmit || (insideGeofence === null && !!geofence)}
          >
            {submitting ? <Spinner data-icon="inline-start" /> : null}
            {submitting ? 'Submitting…' : mode === 'in' ? 'Confirm check in' : 'Confirm check out'}
          </Button>
        </div>
        </CardContent>
      </Card>
    </>
  );
}
