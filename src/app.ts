import express from 'express';
import cors from 'cors';
import dotenv from "dotenv";
import userRouter from './routes/user';
import blogRouter from "./routes/blog";

dotenv.config();

const app = express();

const port = Number(process.env.PORT);

app.use(cors());
app.use(express.json());

app.use("/api/v1/user",userRouter);
app.use("/api/v1/blog",blogRouter);

app.get('/health',(req,res)=>{
    res.status(200).json({
        message:"all ok!"
    });
})

app.listen(port,()=>{
    console.log(`Server is running on port ${port}`);
})
