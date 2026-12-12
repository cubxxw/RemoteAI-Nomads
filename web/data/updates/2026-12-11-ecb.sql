-- European Central Bank, 11 December 2026. Units of each currency per euro.
-- https://www.ecb.europa.eu/stats/exchange/eurofxref/shared/pdf/2026/12/20261211.pdf
-- Append this day only. Preserve earlier rates, prices and city scores.
INSERT INTO fx_rates (id, base, quote, rate, rate_date, source_id, checked_at) VALUES
('ecb:2026-12-11:AUD:1.6561', 'EUR', 'AUD', 1.6561, '2026-12-11', 'ecb:reference-fx', '2026-12-12T03:51:08.081Z'),
('ecb:2026-12-11:BRL:6.2078', 'EUR', 'BRL', 6.2078, '2026-12-11', 'ecb:reference-fx', '2026-12-12T03:51:08.081Z'),
('ecb:2026-12-11:CAD:1.5524', 'EUR', 'CAD', 1.5524, '2026-12-11', 'ecb:reference-fx', '2026-12-12T03:51:08.081Z'),
('ecb:2026-12-11:CHF:0.9297', 'EUR', 'CHF', 0.9297, '2026-12-11', 'ecb:reference-fx', '2026-12-12T03:51:08.081Z'),
('ecb:2026-12-11:CNY:7.2284', 'EUR', 'CNY', 7.2284, '2026-12-11', 'ecb:reference-fx', '2026-12-12T03:51:08.081Z'),
('ecb:2026-12-11:CZK:24.495', 'EUR', 'CZK', 24.495, '2026-12-11', 'ecb:reference-fx', '2026-12-12T03:51:08.081Z'),
('ecb:2026-12-11:DKK:7.4751', 'EUR', 'DKK', 7.4751, '2026-12-11', 'ecb:reference-fx', '2026-12-12T03:51:08.081Z'),
('ecb:2026-12-11:GBP:0.83505', 'EUR', 'GBP', 0.83505, '2026-12-11', 'ecb:reference-fx', '2026-12-12T03:51:08.081Z'),
('ecb:2026-12-11:HKD:8.4751', 'EUR', 'HKD', 8.4751, '2026-12-11', 'ecb:reference-fx', '2026-12-12T03:51:08.081Z'),
('ecb:2026-12-11:HUF:368.43', 'EUR', 'HUF', 368.43, '2026-12-11', 'ecb:reference-fx', '2026-12-12T03:51:08.081Z'),
('ecb:2026-12-11:IDR:19898.95', 'EUR', 'IDR', 19898.95, '2026-12-11', 'ecb:reference-fx', '2026-12-12T03:51:08.081Z'),
('ecb:2026-12-11:ILS:3.5935', 'EUR', 'ILS', 3.5935, '2026-12-11', 'ecb:reference-fx', '2026-12-12T03:51:08.081Z'),
('ecb:2026-12-11:INR:100.004', 'EUR', 'INR', 100.004, '2026-12-11', 'ecb:reference-fx', '2026-12-12T03:51:08.081Z'),
('ecb:2026-12-11:ISK:136.8', 'EUR', 'ISK', 136.8, '2026-12-11', 'ecb:reference-fx', '2026-12-12T03:51:08.081Z'),
('ecb:2026-12-11:JPY:174.42', 'EUR', 'JPY', 174.42, '2026-12-11', 'ecb:reference-fx', '2026-12-12T03:51:08.081Z'),
('ecb:2026-12-11:KRW:1434.19', 'EUR', 'KRW', 1434.19, '2026-12-11', 'ecb:reference-fx', '2026-12-12T03:51:08.081Z'),
('ecb:2026-12-11:MXN:21.5423', 'EUR', 'MXN', 21.5423, '2026-12-11', 'ecb:reference-fx', '2026-12-12T03:51:08.081Z'),
('ecb:2026-12-11:MYR:4.5152', 'EUR', 'MYR', 4.5152, '2026-12-11', 'ecb:reference-fx', '2026-12-12T03:51:08.081Z'),
('ecb:2026-12-11:NOK:10.726', 'EUR', 'NOK', 10.726, '2026-12-11', 'ecb:reference-fx', '2026-12-12T03:51:08.081Z'),
('ecb:2026-12-11:NZD:2.0065', 'EUR', 'NZD', 2.0065, '2026-12-11', 'ecb:reference-fx', '2026-12-12T03:51:08.081Z'),
('ecb:2026-12-11:PHP:69.292', 'EUR', 'PHP', 69.292, '2026-12-11', 'ecb:reference-fx', '2026-12-12T03:51:08.081Z'),
('ecb:2026-12-11:PLN:4.4675', 'EUR', 'PLN', 4.4675, '2026-12-11', 'ecb:reference-fx', '2026-12-12T03:51:08.081Z'),
('ecb:2026-12-11:RON:5.3491', 'EUR', 'RON', 5.3491, '2026-12-11', 'ecb:reference-fx', '2026-12-12T03:51:08.081Z'),
('ecb:2026-12-11:SEK:11.2785', 'EUR', 'SEK', 11.2785, '2026-12-11', 'ecb:reference-fx', '2026-12-12T03:51:08.081Z'),
('ecb:2026-12-11:SGD:1.4024', 'EUR', 'SGD', 1.4024, '2026-12-11', 'ecb:reference-fx', '2026-12-12T03:51:08.081Z'),
('ecb:2026-12-11:THB:36.745', 'EUR', 'THB', 36.745, '2026-12-11', 'ecb:reference-fx', '2026-12-12T03:51:08.081Z'),
('ecb:2026-12-11:TRY:55.4064', 'EUR', 'TRY', 55.4064, '2026-12-11', 'ecb:reference-fx', '2026-12-12T03:51:08.081Z'),
('ecb:2026-12-11:USD:1.082', 'EUR', 'USD', 1.082, '2026-12-11', 'ecb:reference-fx', '2026-12-12T03:51:08.081Z'),
('ecb:2026-12-11:ZAR:18.9058', 'EUR', 'ZAR', 18.9058, '2026-12-11', 'ecb:reference-fx', '2026-12-12T03:51:08.081Z')
ON CONFLICT(base, quote, rate_date, rate) DO NOTHING;
