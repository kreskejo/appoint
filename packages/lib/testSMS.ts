declare global {
  // eslint-disable-next-line no-var
  var testSMS: {
    to: string;
    from: string;
    message: string;
  }[];
}

export const getTestSMS = () => {
  return globalThis.testSMS;
};

export const resetTestSMS = () => {
  globalThis.testSMS = [];
};
