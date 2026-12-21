// Client-side WebAuthn / Platform Biometric helper (Fingerprint, Face ID, Windows Hello)

function bufferToBase64Url(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlToUint8Array(base64Url: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64Url.length % 4)) % 4);
  const base64 = (base64Url + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(base64);
  const buffer = new ArrayBuffer(raw.length);
  const output = new Uint8Array(buffer);
  for (let i = 0; i < raw.length; i++) {
    output[i] = raw.charCodeAt(i);
  }
  return output;
}

function generateRandomBuffer(length = 32): Uint8Array<ArrayBuffer> {
  const buffer = new ArrayBuffer(length);
  const bytes = new Uint8Array(buffer);
  crypto.getRandomValues(bytes);
  return bytes;
}

export async function isBiometricHardwareAvailable(): Promise<{
  supported: boolean;
  reason?: string;
}> {
  if (typeof window === 'undefined') {
    return { supported: false, reason: 'Browser environment unavailable.' };
  }
  if (!window.isSecureContext) {
    return {
      supported: false,
      reason: 'Biometrics require a secure HTTPS connection.',
    };
  }
  if (typeof window.PublicKeyCredential === 'undefined') {
    return {
      supported: false,
      reason: 'This browser does not support WebAuthn biometrics.',
    };
  }
  try {
    const available =
      await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
    if (!available) {
      return {
        supported: false,
        reason:
          'No device biometric sensor (Fingerprint, Face ID, or Screen Lock) was detected.',
      };
    }
    return { supported: true };
  } catch {
    return {
      supported: false,
      reason: 'Unable to check device biometric availability.',
    };
  }
}

function mapWebAuthnError(err: unknown): Error {
  if (err instanceof DOMException) {
    if (err.name === 'NotAllowedError') {
      const inIframe =
        typeof window !== 'undefined' && window.self !== window.top;
      if (inIframe) {
        return new Error(
          'Biometric prompt was cancelled or blocked in embedded preview. Open the app in a full mobile browser tab or installed PWA to use Fingerprint / Face ID.'
        );
      }
      return new Error(
        'Biometric verification was cancelled or timed out. Please try again.'
      );
    }
    if (err.name === 'SecurityError') {
      return new Error(
        'Biometrics cannot run in this frame. Open Amafaranga directly in your browser or installed app.'
      );
    }
    if (err.name === 'InvalidStateError') {
      return new Error('This device already has a biometric passkey registered.');
    }
  }
  return err instanceof Error
    ? err
    : new Error('Biometric authentication failed.');
}

export async function registerBiometricCredential(
  userLabel = 'Amafaranga Owner'
): Promise<string> {
  const check = await isBiometricHardwareAvailable();
  if (!check.supported) {
    throw new Error(check.reason || 'Biometrics unavailable on this device.');
  }

  const userId = generateRandomBuffer(16);
  const challenge = generateRandomBuffer(32);

  try {
    const credential = (await navigator.credentials.create({
      publicKey: {
        challenge,
        rp: {
          name: 'Amafaranga',
        },
        user: {
          id: userId,
          name: userLabel,
          displayName: userLabel,
        },
        pubKeyCredParams: [
          { alg: -7, type: 'public-key' }, // ES256
          { alg: -257, type: 'public-key' }, // RS256
        ],
        authenticatorSelection: {
          authenticatorAttachment: 'platform',
          userVerification: 'required',
          residentKey: 'preferred',
        },
        timeout: 60000,
        attestation: 'none',
      },
    })) as PublicKeyCredential | null;

    if (!credential || !credential.rawId) {
      throw new Error('Could not create biometric credential.');
    }

    return bufferToBase64Url(credential.rawId);
  } catch (err) {
    throw mapWebAuthnError(err);
  }
}

export async function verifyBiometricCredential(
  credentialId: string
): Promise<boolean> {
  if (!credentialId) {
    throw new Error('No biometric credential is enrolled on this device.');
  }
  const check = await isBiometricHardwareAvailable();
  if (!check.supported) {
    throw new Error(check.reason || 'Biometrics unavailable on this device.');
  }

  const challenge = generateRandomBuffer(32);
  const allowId = base64UrlToUint8Array(credentialId);

  try {
    const assertion = (await navigator.credentials.get({
      publicKey: {
        challenge,
        allowCredentials: [
          {
            id: allowId,
            type: 'public-key',
            transports: ['internal'],
          },
        ],
        userVerification: 'required',
        timeout: 60000,
      },
    })) as PublicKeyCredential | null;

    if (!assertion) return false;
    const response = assertion.response as AuthenticatorAssertionResponse;
    return Boolean(
      assertion.rawId &&
        response &&
        response.authenticatorData?.byteLength > 0 &&
        response.signature?.byteLength > 0
    );
  } catch (err) {
    throw mapWebAuthnError(err);
  }
}
