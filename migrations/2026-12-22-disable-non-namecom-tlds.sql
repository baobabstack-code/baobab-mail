-- One-time deactivation of the 26 TLDs not natively auto-registrable via Name.com Core API v1
-- (18 DNS-probed African ccTLDs, 5 DNS-probed non-African TLDs, and 3 API-restricted TLDs).
-- Leaves 83 auto-registrable TLDs active (including .co.za, .com, .io, .dev, .app, .net, .org, .ai).

UPDATE tld_pricing
   SET is_active = FALSE, updated_at = NOW()
 WHERE is_active = TRUE
   AND tld IN (
     -- 18 DNS-probed African ccTLDs
     '.co.zw', '.ac.zw', '.org.zw', '.africa', '.co.ke', '.ke',
     '.com.ng', '.ng', '.co.bw', '.co.tz', '.co.ug', '.co.zm',
     '.com.gh', '.na', '.rw', '.net.za', '.org.za', '.web.za',
     -- 5 DNS-probed non-African TLDs
     '.as', '.com.tr', '.ist', '.org.ge', '.tr',
     -- 3 API-restricted TLDs at name.com
     '.aero', '.net.co', '.ru'
   );
