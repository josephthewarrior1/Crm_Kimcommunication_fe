import { crmApiBase, crmAuthHeaders, notifyCrmSessionEnded } from '../utils/tagtogAuth';
/**
 * API Service
 * 
 * Centralized service for handling all API operations.
 * Provides a clean interface for backend communication with proper error handling.
 * 
 * @author Juan
 * @version 1.0
 */

// API base configuration
const API_BASE = crmApiBase;

/**
 * Get authentication headers for API requests
 * 
 * @param extra - Additional headers to include
 * @returns Headers object with authentication
 */
export const getAuthHeaders = crmAuthHeaders;
export type ApiFailure = { status: number; code?: string };

/**
 * Base API service class with common functionality
 */
export class ApiService {
  protected baseUrl: string;

  constructor(baseUrl: string = API_BASE) {
    this.baseUrl = baseUrl;
  }

  /**
   * Make a GET request to the API
   * 
   * @param endpoint - API endpoint
   * @param options - Request options
   * @returns Promise with response data
   */
  protected async get<T>(endpoint: string, options?: RequestInit): Promise<T> {
    try {
      const response = await fetch(`${this.baseUrl}${endpoint}`, {
        method: 'GET',
        headers: getAuthHeaders(),
        cache: 'no-store',
        ...options
      });

      if (!response.ok) {
        await this.handleErrorResponse(response);
      }

      if (response.status === 204) return undefined as T;
      const text = await response.text();
      if (!text || !text.trim()) return undefined as T;
      try { return JSON.parse(text) as T; } catch { return text as unknown as T; }
    } catch (error) {
      if (!options?.signal?.aborted) console.error(`GET ${endpoint} failed:`, error);
      throw error;
    }
  }

  /**
   * Make a POST request to the API
   * 
   * @param endpoint - API endpoint
   * @param data - Request body data
   * @param options - Request options
   * @returns Promise with response data
   */
  protected async post<T>(endpoint: string, data?: any, options?: RequestInit, onRejected?: (failure: ApiFailure) => void): Promise<T> {
    try {
      const response = await fetch(`${this.baseUrl}${endpoint}`, {
        method: 'POST',
        headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
        body: data ? JSON.stringify(data) : undefined,
        cache: 'no-store',
        ...options
      });

      if (!response.ok) {
        await this.handleErrorResponse(response, onRejected);
      }

      if (response.status === 204) return undefined as T;
      const text = await response.text();
      if (!text || !text.trim()) return undefined as T;
      try { return JSON.parse(text) as T; } catch { return text as unknown as T; }
    } catch (error) {
      console.error(`POST ${endpoint} failed:`, error);
      throw error;
    }
  }

  /**
   * Make a POST multipart/form-data request to the API
   *
   * @param endpoint - API endpoint
   * @param formData - Form data payload
   * @param options - Request options
   * @returns Promise with response data
   */
  protected async postFormData<T>(endpoint: string, formData: FormData, options?: RequestInit): Promise<T> {
    try {
      const response = await fetch(`${this.baseUrl}${endpoint}`, {
        method: 'POST',
        headers: getAuthHeaders(),
        body: formData,
        cache: 'no-store',
        ...options
      });

      if (!response.ok) {
        await this.handleErrorResponse(response);
      }

      if (response.status === 204) return undefined as T;
      const text = await response.text();
      if (!text || !text.trim()) return undefined as T;
      try { return JSON.parse(text) as T; } catch { return text as unknown as T; }
    } catch (error) {
      console.error(`POST ${endpoint} failed:`, error);
      throw error;
    }
  }

  /**
   * Make a PUT request to the API
   * 
   * @param endpoint - API endpoint
   * @param data - Request body data
   * @param options - Request options
   * @returns Promise with response data
   */
  protected async put<T>(endpoint: string, data?: any, options?: RequestInit): Promise<T> {
    try {
      const response = await fetch(`${this.baseUrl}${endpoint}`, {
        method: 'PUT',
        headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
        body: data ? JSON.stringify(data) : undefined,
        cache: 'no-store',
        ...options
      });

      if (!response.ok) {
        await this.handleErrorResponse(response);
      }

      if (response.status === 204) return undefined as T;
      const text = await response.text();
      if (!text || !text.trim()) return undefined as T;
      try { return JSON.parse(text) as T; } catch { return text as unknown as T; }
    } catch (error) {
      console.error(`PUT ${endpoint} failed:`, error);
      throw error;
    }
  }

  protected async patch<T>(endpoint: string, data?: any, options?: RequestInit): Promise<T> {
    try {
      const response = await fetch(`${this.baseUrl}${endpoint}`, {
        method: 'PATCH',
        headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
        body: data ? JSON.stringify(data) : undefined,
        cache: 'no-store',
        ...options
      });

      if (!response.ok) {
        await this.handleErrorResponse(response);
      }

      if (response.status === 204) return undefined as T;
      const text = await response.text();
      if (!text || !text.trim()) return undefined as T;
      try { return JSON.parse(text) as T; } catch { return text as unknown as T; }
    } catch (error) {
      console.error(`PATCH ${endpoint} failed:`, error);
      throw error;
    }
  }

  /**
   * Make a DELETE request to the API
   * 
   * @param endpoint - API endpoint
   * @param options - Request options
   * @returns Promise with response data
   */
  protected async delete<T>(endpoint: string, options?: RequestInit): Promise<T> {
    try {
      const response = await fetch(`${this.baseUrl}${endpoint}`, {
        method: 'DELETE',
        headers: getAuthHeaders(),
        cache: 'no-store',
        ...options
      });

      if (!response.ok) {
        await this.handleErrorResponse(response);
      }

      // Handle 204 No Content - no body to parse
      if (response.status === 204) {
        return undefined as T;
      }

      const text = await response.text();
      if (!text) {
        return undefined as T;
      }

      try {
        return JSON.parse(text) as T;
      } catch {
        return text as unknown as T;
      }
    } catch (error) {
      console.error(`DELETE ${endpoint} failed:`, error);
      throw error;
    }
  }

  /**
   * Handle error responses and format readable error messages.
   */
  private async handleErrorResponse(response: Response, onRejected?: (failure: ApiFailure) => void): Promise<never> {
    let code: string | undefined;
    let message = `HTTP ${response.status}: ${response.statusText}`;

    try {
      const text = await response.text();
      if (text && text.trim()) {
        try {
          const errorData = JSON.parse(text);
          if (typeof errorData?.error === 'string' && errorData.error.trim()) {
            message = errorData.error;
            code = errorData.error;
          } else if (typeof errorData?.message === 'string' && errorData.message.trim()) {
            message = errorData.message;
          } else if (typeof errorData?.message === 'object' && errorData.message !== null) {
            message = JSON.stringify(errorData.message);
          }
        } catch {
          // Reverse proxies can return a complete HTML page instead of an API error.
          if (!/text\/html/i.test(response.headers?.get('content-type') || '') && !/^\s*</.test(text)) {
            message = text;
          }
        }
      }
    } catch {
      // Fallback to default message on error reading response text
    }

    if (/<!doctype\s+html\b|<html\b/i.test(message)) {
      message = `HTTP ${response.status}: ${response.statusText}`;
      code = undefined;
    }

    // Friendly fallback for 401 Unauthorized
    if (response.status === 401) {
      if (!message || message.startsWith('HTTP 401') || message.toLowerCase() === 'unauthorized') {
        message = 'Username/email atau password salah. Silakan coba lagi!';
      }
    }

    const failure = { status: response.status, code };
    try { onRejected?.(failure); } finally { notifyCrmSessionEnded(response.status); }
    throw Object.assign(new Error(message), failure);
  }
}
