// Loopback-only component fixture. No Supabase connection or Stripe requests.
import {createServer} from 'vite';
const server=await createServer({
  server:{host:'127.0.0.1',port:5187,strictPort:true},
  plugins:[{
    name:'local-card-fixture',
    transform(source,id){
      if(id.endsWith('/src/AdminCardPayment.jsx'))return source.replace('https://js.stripe.com/clover/stripe.js','/tools/card-fixture.js');
    },
    configureServer(vite){
      vite.middlewares.use((req,res,next)=>{
        if(req.url==='/')req.url='/tools/card-preview.html';
        res.setHeader('Content-Security-Policy',"connect-src 'self' ws://127.0.0.1:5187; script-src 'self' 'unsafe-inline'; frame-src 'none'");
        next();
      });
    },
  }]
});
await server.listen();
server.printUrls();
