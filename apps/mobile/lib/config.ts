import { Platform } from 'react-native';

const productionUrl = "https://chennaifinance.advantixagi.com/api/v1";

const getApiUrl = () => {
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
        const host = window.location.hostname;
        if (host === 'localhost' || host === '127.0.0.1') {
            return "http://localhost:4000/api/v1";
        }
    }

    return productionUrl;
};

export const API_URL = getApiUrl();
