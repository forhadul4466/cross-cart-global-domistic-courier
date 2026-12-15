import {
  default as axios,
  setTokens,
  clearTokens,
  loadTokens,
  setLogoutHandler,
  getAccessToken,
  authApi,
  usersApi,
  merchantsApi,
  parcelsApi,
  ridersApi,
  pickupsApi,
  deliveriesApi,
  hubsApi,
  financeApi,
  supportApi,
  notificationsApi,
  reportingApi,
  routeApi,
} from '@crosscart/api-client';

const apiUrl = process.env.NEXT_PUBLIC_API_URL || 'https://cross-cart-local-load-balancer.onrender.com/api/v1';

if (typeof window !== 'undefined') {
  loadTokens();
}

export {
  axios,
  setTokens,
  clearTokens,
  loadTokens,
  setLogoutHandler,
  getAccessToken,
  authApi,
  usersApi,
  merchantsApi,
  parcelsApi,
  ridersApi,
  pickupsApi,
  deliveriesApi,
  hubsApi,
  financeApi,
  supportApi,
  notificationsApi,
  reportingApi,
  routeApi,
};

export { apiUrl };
