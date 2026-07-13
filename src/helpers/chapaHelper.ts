import axios from 'axios';
import config from '../config';
import { logger } from '../shared/logger';

// ------------ check balance ------------
/**
 * Checks if the Chapa account balance
 * @param currency Currency code (e.g., 'ETB' or 'USD')
 */

interface ChapaBalanceItem {
  currency: string; // e.g., 'ETB', 'USD'
  available_balance: number; // Ready to use/transfer
  ledger_balance: number; // Total including pending funds
}

interface ChapaBalanceResponse {
  message: string;
  status: string;
  data: ChapaBalanceItem[];
}
const secretKey = config.chapa.secret_key;
async function checkChapaBalance(currency: string): Promise<number> {
  if (!secretKey) {
    throw new Error('Chapa secret key is missing from environment variables.');
  }

  try {
    // Axios strictly typed request
    const response = await axios.get<ChapaBalanceResponse>(
      'https://api.chapa.co/v1/balances',
      {
        headers: {
          Authorization: `Bearer ${secretKey}`,
          'Content-Type': 'application/json',
        },
      },
    );

    // Axios wraps the response payload inside the .data object
    const balanceDataList = response.data.data;

    // Find the wallet for your specific currency
    const currencyWallet = balanceDataList.find(
      item => item.currency.toUpperCase() === currency.toUpperCase(),
    );

    if (!currencyWallet) {
      console.error(
        `No active balance wallet found on Chapa for currency: ${currency}`,
      );
      return 0;
    }

    console.log(
      `Current Chapa Available Balance: ${currencyWallet.available_balance} ${currency}`,
    );

    // Compare available balance against your intended transfer amount
    return currencyWallet.available_balance;
  } catch (error) {
    if (axios.isAxiosError(error)) {
      logger.error(
        'Chapa API Axios Error:',
        error.response?.data || error.message,
      );
    } else {
      logger.error('An unexpected error occurred in Chapa:', error);
    }

    return 0;
  }
}


// =============== get chapa bank list ===============
async function getChapaBankList() {
  try {
    const response = await axios.get('https://api.chapa.co/v1/banks', 
      {
        headers: {
          Authorization: `Bearer ${secretKey}`,
          'Content-Type': 'application/json',
        },
      },
    );
    return response.data.data;
  } catch (error) {
    if (axios.isAxiosError(error)) {
      logger.error(
        'Chapa API Axios Error:',
        error.response?.data || error.message,
      );
    } else {
      logger.error('An unexpected error occurred in Chapa:', error);
    }
  }
}

export const chapaHelper = {
  checkChapaBalance,
  getChapaBankList,
};
