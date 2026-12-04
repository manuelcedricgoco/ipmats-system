import { AlertTriangle, Camera, Loader2, MapPin, RotateCcw, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import Button from '../common/Button.jsx';
import { askLocation, captureFrame, cameraErrorMessage, gpsBlockedMessage, gpsErrorMessage, WEAK_GPS_M } from '../../lib/cameraCapture.js';

/**
 * The phone's camera, live, with its GPS fix shown under it (lib/cameraCapture.js).
 * The location permission is asked first and the camera only once it is given; the shutter then waits for a GPS
 * fix: a photo without one would be flagged. A refused or blocked GPS calls `onLocationBlocked(message)` (the form
 * closes the camera). On the shot, `onCapture` gets `{ file, width, height, latitude, longitude, accuracy, capturedAt }`;
 * the camera and GPS are switched off when this closes.
 */
export default function CameraCapture({ onCapture, onCancel, onLocationBlocked }) {
  const video = useRef(null);
  const fixRef = useRef(null);
  const [ready, setReady] = useState(false);
  const [camError, setCamError] = useState(null);
  const [fix, setFix] = useState(null); // { latitude, longitude, accuracy }
  const [gpsError, setGpsError] = useState(null);
  const [shooting, setShooting] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [allowed, setAllowed] = useState(false); // the location permission was given
  const blocked = useRef(onLocationBlocked);
  blocked.current = onLocationBlocked;

  // 1. the location permission, on its own
  useEffect(() => {
    let off = false;
    askLocation()
      .then(() => !off && setAllowed(true))
      .catch((e) => {
        if (off) return;
        blocked.current?.(
          e?.code === 0 ? 'This browser cannot share its location, so a photo cannot be taken here. Upload a photo instead.' : gpsBlockedMessage(),
        );
      });
    return () => {
      off = true;
    };
  }, []);

  // 2. the camera (rear one when there is one)
  useEffect(() => {
    if (!allowed) return undefined;
    let stream = null;
    let stopped = false;
    setReady(false);
    setCamError(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setCamError(
        window.isSecureContext === false
          ? 'The camera only works when this site is opened over https. Upload a photo instead.'
          : 'This browser cannot open the camera. Upload a photo instead.',
      );
      return undefined;
    }
    navigator.mediaDevices
      .getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 4096 }, height: { ideal: 3072 } } })
      .then((s) => {
        if (stopped) return s.getTracks().forEach((t) => t.stop());
        stream = s;
        if (video.current) video.current.srcObject = s;
      })
      .catch((e) => !stopped && setCamError(cameraErrorMessage(e)));
    return () => {
      stopped = true;
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, [attempt, allowed]);

  // 3. the GPS, followed for as long as the camera is open, so the fix is fresh at the shot
  useEffect(() => {
    if (!allowed) return undefined;
    setGpsError(null);
    const id = navigator.geolocation.watchPosition(
      (pos) => {
        const next = { latitude: pos.coords.latitude, longitude: pos.coords.longitude, accuracy: pos.coords.accuracy };
        fixRef.current = next;
        setFix(next);
        setGpsError(null);
      },
      (e) => {
        if (e?.code === 1) blocked.current?.(gpsBlockedMessage()); // turned off while the camera was open
        else if (!fixRef.current) setGpsError(gpsErrorMessage(e));
      },
      { enableHighAccuracy: true, maximumAge: 0, timeout: 30000 },
    );
    return () => navigator.geolocation.clearWatch(id);
  }, [attempt, allowed]);

  const shoot = async () => {
    const at = new Date();
    const where = fixRef.current;
    if (!where || !video.current) return;
    setShooting(true);
    try {
      const shot = await captureFrame(video.current, at);
      onCapture({ ...shot, ...where, capturedAt: at.toISOString() });
    } catch (e) {
      setCamError(e.message);
      setShooting(false);
    }
  };

  const weak = fix && fix.accuracy > WEAK_GPS_M;
  return (
    <section aria-label="Take a photo" className="space-y-3">
      <div className="relative overflow-hidden rounded-lg bg-slate-900">
        {camError ? (
          <div className="flex aspect-[4/3] flex-col items-center justify-center gap-3 p-6 text-center text-sm text-white">
            <AlertTriangle className="h-7 w-7 text-amber-400" aria-hidden />
            <p>{camError}</p>
            <Button size="sm" variant="secondary" icon={RotateCcw} onClick={() => setAttempt((n) => n + 1)}>Try again</Button>
          </div>
        ) : (
          <>
            <video
              ref={video}
              autoPlay
              playsInline
              muted
              onLoadedMetadata={() => setReady(true)}
              className="aspect-[4/3] w-full bg-slate-900 object-contain"
              aria-label="Camera view"
            />
            {!ready && (
              <p className="absolute inset-0 flex items-center justify-center gap-2 px-6 text-center text-sm text-white">
                <Loader2 className="h-4 w-4 shrink-0 animate-spin" aria-hidden />
                {allowed ? 'Opening the camera…' : 'Allow location (GPS) when the phone asks. The camera opens next.'}
              </p>
            )}
          </>
        )}
      </div>

      <p className={`flex items-start gap-2 rounded-md px-3 py-2 text-sm ${gpsError || weak ? 'bg-amber-50 text-amber-900' : fix ? 'bg-emerald-50 text-emerald-900' : 'bg-slate-50 text-slate-600'}`} role="status">
        {fix ? <MapPin className="mt-0.5 h-4 w-4 shrink-0" aria-hidden /> : gpsError ? <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden /> : <Loader2 className="mt-0.5 h-4 w-4 shrink-0 animate-spin" aria-hidden />}
        <span>
          {fix ? (
            <>
              GPS: <span className="font-mono">{fix.latitude.toFixed(5)}, {fix.longitude.toFixed(5)}</span> (±{Math.round(fix.accuracy)} m)
              {weak && <span className="block text-xs">The GPS is weak. Step outside or wait a moment for a closer fix.</span>}
            </>
          ) : (
            gpsError || 'Getting this phone\'s GPS location… The photo can be taken once it is found.'
          )}
        </span>
      </p>
      <p className="text-xs text-slate-500">
        Hold the phone level and point it at the work. The photo is saved with this phone&apos;s GPS location and the time it is taken, and is shown
        in the 360° viewer as a view straight ahead.
      </p>
      <div className="flex flex-wrap justify-end gap-2">
        <Button variant="secondary" icon={X} onClick={onCancel}>Back</Button>
        <Button icon={Camera} onClick={shoot} loading={shooting} disabled={!ready || !fix || Boolean(camError)}>Take photo</Button>
      </div>
    </section>
  );
}
