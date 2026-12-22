-- Permanently remove all adult-content TLDs from the domain storefront pricing table.
DELETE FROM tld_pricing
 WHERE LOWER(tld) IN (
   '.adult',
   '.porn',
   '.sex',
   '.sexy',
   '.xxx',
   '.cams',
   '.webcam',
   '.erotica',
   '.escort',
   '.strip'
 );
