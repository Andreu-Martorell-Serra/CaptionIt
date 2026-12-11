\getenv jwt_secret JWT_SECRET
\getenv jwt_exp JWT_EXPIRY

ALTER ROLE authenticator SET "app.settings.jwt_secret" TO :'jwt_secret';
ALTER ROLE authenticator SET "app.settings.jwt_exp" TO :'jwt_exp';