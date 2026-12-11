import { API_BASE_URL } from './config';

interface LoginCredentials {
  email: string;
  password: string;
  rememberMe?: boolean;
}

interface User {
  id: string;
  name: string;
  email: string;
  verified: boolean;
  avatar?: string;
}

// The role of the caller's highest live assignment, as /api/auth/signin and
// /api/auth/is-auth send it. A super admin gets level 'system'.
export interface AuthRole {
  id: string;
  name: string;
  displayName?: string;
  level: 'system' | 'union' | 'conference' | 'church' | 'team' | 'service';
}

interface AuthResponse {
  success: boolean;
  message: string;
  data?: {
    user: User;
    token: string;
    permissions?: string[];
    role?: AuthRole | null;
  };
  err?: string;
}

interface ForgotPasswordResponse {
  success: boolean;
  message: string;
  err?: string;
}

export class AuthService {
  static readonly TOKEN_KEY = 'acs_token';
  // Older builds wrote this flag next to the token; nothing reads it now, so clearing removes it.
  private static readonly LEGACY_REMEMBER_KEY = 'acs_remember';

  private static getAuthHeaders(token?: string): HeadersInit {
    const headers: HeadersInit = {
      'Content-Type': 'application/json',
    };

    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }

    return headers;
  }

  static async login(credentials: LoginCredentials): Promise<AuthResponse> {
    try {
      const response = await fetch(`${API_BASE_URL}/api/auth/signin`, {
        method: 'POST',
        headers: this.getAuthHeaders(),
        body: JSON.stringify({
          email: credentials.email,
          password: credentials.password,
        }),
        credentials: 'include',
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.err || data.message || 'Login failed');
      }

      if (data.data?.token) {
        this.setToken(data.data.token, credentials.rememberMe === true);
      }

      return data;
    } catch (error) {
      console.error('Login error:', error);
      return {
        success: false,
        message: error instanceof Error ? error.message : 'Login failed',
        err: error instanceof Error ? error.message : 'Login failed',
      };
    }
  }

  static async verifyAuth(): Promise<AuthResponse> {
    const token = this.getToken();
    if (!token) {
      return {
        success: false,
        message: 'No token found',
        err: 'No token found',
      };
    }

    try {
      const response = await fetch(`${API_BASE_URL}/api/auth/is-auth`, {
        method: 'GET',
        headers: this.getAuthHeaders(token),
        credentials: 'include',
      });

      const data = await response.json();

      if (!response.ok) {
        this.removeToken();
        throw new Error(data.err || 'Authentication verification failed');
      }

      return {
        success: true,
        message: 'Authentication verified',
        data: {
          user: data.data.user,
          permissions: data.data.permissions,
          role: data.data.role,
          token,
        },
      };
    } catch (error) {
      console.error('Auth verification error:', error);
      return {
        success: false,
        message: error instanceof Error ? error.message : 'Authentication verification failed',
        err: error instanceof Error ? error.message : 'Authentication verification failed',
      };
    }
  }

  static async forgotPassword(email: string): Promise<ForgotPasswordResponse> {
    try {
      const response = await fetch(`${API_BASE_URL}/api/auth/forgot-password`, {
        method: 'POST',
        headers: this.getAuthHeaders(),
        body: JSON.stringify({ email }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.err || data.message || 'Failed to send reset email');
      }

      return {
        success: true,
        message: data.message || 'Password reset email sent',
      };
    } catch (error) {
      console.error('Forgot password error:', error);
      return {
        success: false,
        message: error instanceof Error ? error.message : 'Failed to send reset email',
        err: error instanceof Error ? error.message : 'Failed to send reset email',
      };
    }
  }

  static async resetPassword(token: string, password: string): Promise<ForgotPasswordResponse> {
    try {
      const response = await fetch(`${API_BASE_URL}/api/auth/reset-password`, {
        method: 'POST',
        headers: this.getAuthHeaders(),
        body: JSON.stringify({ token, password }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.err || data.message || 'Failed to reset password');
      }

      return {
        success: true,
        message: data.message || 'Password has been reset successfully',
      };
    } catch (error) {
      console.error('Reset password error:', error);
      return {
        success: false,
        message: error instanceof Error ? error.message : 'Failed to reset password',
        err: error instanceof Error ? error.message : 'Failed to reset password',
      };
    }
  }

  // "Remember me" keeps the token in localStorage, which outlives the browser.
  // Without it the token goes in sessionStorage, which the browser drops when the session ends.
  static setToken(token: string, remember: boolean): void {
    this.removeToken();
    (remember ? localStorage : sessionStorage).setItem(this.TOKEN_KEY, token);
  }

  static getToken(): string | null {
    return sessionStorage.getItem(this.TOKEN_KEY) ?? localStorage.getItem(this.TOKEN_KEY);
  }

  static removeToken(): void {
    sessionStorage.removeItem(this.TOKEN_KEY);
    localStorage.removeItem(this.TOKEN_KEY);
    localStorage.removeItem(this.LEGACY_REMEMBER_KEY);
  }

  static isAuthenticated(): boolean {
    return !!this.getToken();
  }

  // Signs out on this device at once, then asks the API to revoke the token so a copy of it
  // stops working. A failed request (offline, token already expired) never blocks signing out.
  static async logout(): Promise<void> {
    const token = this.getToken();
    this.removeToken();
    window.dispatchEvent(new CustomEvent('logout'));
    if (!token) return;

    try {
      await fetch(`${API_BASE_URL}/api/auth/logout`, {
        method: 'POST',
        headers: this.getAuthHeaders(token),
        credentials: 'include',
      });
    } catch (error) {
      console.warn('Logout request failed; signed out on this device only:', error);
    }
  }
}
