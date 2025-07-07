var mySqlConnectionString = {
    connection: {
        dev: {
        //   host: process.env.DBHOSTNAME,
        //   user: process.env.DBUNAME,
        //   password: process.env.DBPASS,
        //   database: process.env.DBNAME
        host: 'localhost',
        user: 'root',
        password: 'root',
        database: 'powerbi-embed'
        },
        qu: {
            host: 'localhost',
            user: 'root',
            password: 'root',
            database: 'powerbi-embed'
        }
    }
}

module.exports.mySqlConnectionString = mySqlConnectionString;