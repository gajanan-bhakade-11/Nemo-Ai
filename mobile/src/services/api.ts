import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
import Constants from 'expo-constants';

const STORAGE_TOKEN_KEY = 'nemo_auth_token';
const STORAGE_URL_KEY = 'nemo_api_url_override';

function getDefaultBaseUrl() {
  const configuredUrl = process.env.EXPO_PUBLIC_API_URL?.trim().replace(/\/+$/, '');
  if (configuredUrl) {
    return configuredUrl.endsWith('/api') ? configuredUrl : `${configuredUrl}/api`;
  }

  if (Platform.OS === 'web') return 'http://localhost:4000/api';

  const hostUri =
    (Constants.expoConfig as any)?.hostUri ||
    (Constants as any)?.manifest?.hostUri ||
    '';
  const host = hostUri.split(':')[0];

  if (Platform.OS === 'android' && (host === '' || host.startsWith('10.0.2.') || host === 'localhost' || host === '127.0.0.1')) {
    return 'http://10.0.2.2:4000/api';
  }
  if (host && host !== 'localhost' && host !== '127.0.0.1') {
    return `http://${host}:4000/api`;
  }
  return 'http://localhost:4000/api';
}

let cachedBaseUrl: string | null = null;
let cachedToken: string | null = null;

export async function getApiBaseUrl(): Promise<string> {
  if (cachedBaseUrl) return cachedBaseUrl;
  const saved = await AsyncStorage.getItem(STORAGE_URL_KEY);
  const defaultBaseUrl = getDefaultBaseUrl();
  const baseUrl =
    saved === 'http://10.0.2.2:4000/api' && defaultBaseUrl !== saved
      ? defaultBaseUrl
      : saved || defaultBaseUrl;
  cachedBaseUrl = baseUrl;
  if (baseUrl === defaultBaseUrl) {
    await AsyncStorage.setItem(STORAGE_URL_KEY, baseUrl);
  }
  return baseUrl;
}

export async function setApiBaseUrl(url: string): Promise<void> {
  const clean = url.trim().replace(/\/+$/, '');
  const withApi = clean.endsWith('/api') ? clean : `${clean}/api`;
  cachedBaseUrl = withApi;
  await AsyncStorage.setItem(STORAGE_URL_KEY, withApi);
}

export async function getAuthToken(): Promise<string | null> {
  if (cachedToken) return cachedToken;
  cachedToken = await AsyncStorage.getItem(STORAGE_TOKEN_KEY);
  return cachedToken;
}

export async function setAuthToken(token: string | null): Promise<void> {
  cachedToken = token;
  if (token) {
    await AsyncStorage.setItem(STORAGE_TOKEN_KEY, token);
  } else {
    await AsyncStorage.removeItem(STORAGE_TOKEN_KEY);
  }
}

export async function apiRequest<T = any>(
  endpoint: string,
  options: {
    method?: 'GET' | 'POST' | 'PUT' | 'DELETE';
    body?: any;
    isFormData?: boolean;
  } = {}
): Promise<T> {
  const baseUrl = await getApiBaseUrl();
  const token = await getAuthToken();

  const headers: Record<string, string> = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (!options.isFormData && options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }

  let response: Response;
  try {
    response = await fetch(`${baseUrl}${endpoint}`, {
      method: options.method || 'GET',
      headers,
      body: options.isFormData
        ? options.body
        : options.body !== undefined
        ? JSON.stringify(options.body)
        : undefined,
    });
  } catch (err) {
    throw new Error(
      `Cannot reach Nemo server (${baseUrl}). Ensure the Node.js backend is running on port 4000 or update the server URL in Settings.`
    );
  }

  const text = await response.text();
  let data: any = {};
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = { error: text };
  }

  if (!response.ok) {
    throw new Error(data?.error || `Request failed (${response.status})`);
  }

  return data as T;
}
