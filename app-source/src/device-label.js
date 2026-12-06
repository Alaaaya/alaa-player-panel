// User names take precedence over the label reported by the device.
export const deviceLabel = device => device.customer || device.model || '';
