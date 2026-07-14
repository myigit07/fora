/** @type {import('next').NextConfig} */
const nextConfig = {
  experimental: {
    serverActions: {
      // Server Actions default to a 1 MB body limit, which silently rejects
      // company logo uploads before uploadCompanyLogo's own 2 MB check runs.
      bodySizeLimit: "3mb",
    },
  },
};

export default nextConfig;
