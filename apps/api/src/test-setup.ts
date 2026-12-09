process.env.NODE_ENV = "test";
process.env.MONGODB_URI ??= "mongodb://127.0.0.1:27017/airquality_test";
process.env.AUTH_SECRET ??= "airquality-integration-test-secret-at-least-32-characters";
