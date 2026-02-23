import express, { Request, Response } from "express";
import jwt from "jsonwebtoken";
import { prisma } from "../prisma/client";
import { generateSlug } from "../utils/generateSlug";
import { getUserTagAffinity } from "../utils/getUserTagAffinity";
import { getFeedCandidates, scorePostForUser } from "../utils/getFeedCandidates";
import { applyCursorFilter } from "../utils/applyCursorFilter";
import { authMiddleware } from "../utils/authMiddleware";

const router = express.Router();
const JWT_SECRET = process.env.JWT_SECRET;

if (!JWT_SECRET) {
  throw new Error("JWT_SECRET not defined");
}

router.use(authMiddleware);

router.put("/me/name",async(req:Request,res:Response)=>{
    const body = req.body;
    const name=body.name;
    //@ts-ignore
    const userId=req.userId;

    const Prisma=prisma;
    await prisma.user.update({
        where:{
            id:userId
        },
        data:{
            username:name
        }
    })

    return res.status(200).json({message:"Name updated successfully"});
})

router.post("/",async(req:Request,res:Response)=>{
    const body=req.body;
    const title=body.title;
    const content=body.content;
    //@ts-ignore
    const userId=req.userId;
    const Prisma=prisma;

    const newPost=await prisma.post.create({
        data:{
            title,
            content,
            authorId:userId,
            published:false,
            publishedAt:null,
            slug:null
        }
    });

    return res.status(201).json({message:"Post created successfully",post:newPost});
})

router.post("/publish/:id", async (req: Request, res: Response) => {
  const postId = req.params.id;
  //@ts-ignore
  const userId = req.userId;
  const { tags } = req.body;

  if (!Array.isArray(tags)) {
    return res.status(400).json({ message: "Tags must be an array" });
  }

  // 1️⃣ Verify ownership + unpublished
  const post = await prisma.post.findFirst({
    where: {
      id: postId,
      authorId: userId,
      published: false
    }
  });

  if (!post) {
    return res.status(404).json({ message: "Post not found or already published" });
  }

  const slug = generateSlug(post.title);

  // 2️⃣ Normalize tags
  const normalizedTags = [
    ...new Set(
      tags.map((t: string) => t.trim().toLowerCase())
    )
  ];

  try {
    //@ts-ignore
    await prisma.$transaction(async (tx) => {

      // 3️⃣ Upsert tags
      const tagRecords = await Promise.all(
        normalizedTags.map((tagName: string) =>
          tx.tag.upsert({
            where: { name: tagName },
            update: {},
            create: { name: tagName }
          })
        )
      );

      // 4️⃣ Attach tags to post
      await tx.postTag.createMany({
        data: tagRecords.map(tag => ({
          postId,
          tagId: tag.id
        })),
        skipDuplicates: true
      });

      // 5️⃣ Mark post as published
      await tx.post.update({
        where: { id: postId },
        data: {
          published: true,
          publishedAt: new Date(),
          slug
        }
      });
    });

    return res.status(200).json({ message: "Post published successfully" });

  } catch (error) {
    console.error(error);
    return res.status(500).json({ message: "Failed to publish post" });
  }
});

router.get("/tag/:tag", async (req: Request, res: Response) => {
    //@ts-ignore
    const tagName = req.params.tag.toLowerCase().trim();
    const Prisma=prisma;

    const tag=await Prisma.tag.findUnique({
        where:{
            name:tagName
        }
    })

    if(!tag){
        return res.status(404).json({message:"Tag not found"});
    }

    const posts=await Prisma.post.findMany({
        where:{
            published:true,
            tags:{
                some:{
                    tagId:tag.id
                }
            }
        },
        orderBy:{
            updatedAt:"desc"
        }
    })

    return res.status(200).json({posts});
});

router.post("/update",async(req:Request,res:Response)=>{
    const body = req.body;
    //@ts-ignore
    const userId=req.userId;
    const Prisma=prisma;

    const updated=await Prisma.post.update({
        where:{
            id:body.id,
            authorId:userId
        },
        data:{
            title:body.title,
            content:body.content
        }
    })
    return res.status(200).json({message:"Post updated successfully",post:updated});
});

router.get("/me/posts",async(req:Request,res:Response)=>{
    //@ts-ignore
    const userId=req.userId;
    const Prisma=prisma;

    const posts=await Prisma.post.findMany({
      where:{
        authorId:userId
      },
      orderBy:{
        updatedAt:"desc"
      }
    })

    return res.status(200).json({posts});
});

router.get("/author/:username/posts",async(req:Request,res:Response)=>{
    const username=req.params.username;
    const Prisma=prisma;

    const posts=await Prisma.post.findMany({
        where:{
            published:true,
            username
        },
        orderBy:{
            updatedAt:"desc"
        }
    })

    return res.status(200).json({posts});
})

router.get("/:slug",async(req:Request,res:Response)=>{
    const slug = req.params.slug;
    const Prisma=prisma;

    const post = await Prisma.post.findFirst({
        where:{
            slug,
            OR:[
                {published:true},
                //@ts-ignore
                {authorId:req.userId}
            ]
        }
    })

    if(!post){
        return res.status(404).json({message:"Post not found"});
    }

    //@ts-ignore
    if(post.published && post.authorId!==req.userId){
        await Prisma.postView.create({
            data:{
                //@ts-ignore
                userId:req.userId,
                postId:post.id
            }
        });
    }

    return res.status(200).json({post});
});

router.get("/trending/top",async(req:Request,res:Response)=>{
    const Prisma = prisma;
    const since = new Date(Date.now() - 24 * 60 * 60 * 1000);

    const viewsPerPost = await Prisma.postView.groupBy({
        by:["postId"],
        where:{
            createdAt:{gte:since}
        },
        _count:{
            postId:true
        }
    });

  //structure viewsPerPost = [
  //   {
  //     postId: "post_1",
  //     _count: { postId: 42 }
  //   },
  //   {
  //     postId: "post_2",
  //     _count: { postId: 17 }
  //   },
  // ];

  //@ts-ignore
    const postIds = viewsPerPost.map(v => v.postId);

    if(postIds.length===0){
        return res.json([]);
    }

    const postTags=await Prisma.postTag.findMany({
        where:{
            postId:{in:postIds}
        },
        select:{
            postId:true,
            tagId:true,
            tag:{
                select:{
                    name:true
                }
            }
        }
    });

  // structure postTags = const postTags = [
  //   {
  //     postId: "post_1",
  //     tagId: "tag_1",
  //     tag: { name: "backend" }
  //   },
  //   {
  //     postId: "post_1",
  //     tagId: "tag_2",
  //     tag: { name: "databases" }
  //   }
  // ];

    const tagScoreMap=new Map();

    for(const view of viewsPerPost){
        //@ts-ignore
        for(const pt of postTags.filter(p => p.postId === view.postId)){
            const existing=tagScoreMap.get(pt.tagId);
            if (existing) {
            existing.score += view._count.postId;
            } else {
            tagScoreMap.set(pt.tagId, {
                tagId: pt.tagId,
                name: pt.tag.name,
                score: view._count.postId
            });
        }}
    }

    const trendingTags = Array.from(tagScoreMap.values())
    .sort((a, b) => b.score - a.score)
    .slice(0, 5);

    return res.json(trendingTags);
});

router.get("/trending/posts",async(req:Request,res:Response)=>{
    const Prisma = prisma;

    const trendingPosts = await Prisma.trendingPost.findMany({
        orderBy:{rank:"asc"},
        include:{
            post:{
                select:{
                    id:true,
                    title:true,
                    slug:true,
                    author:{
                        select:{
                            id:true,
                            name:true
                        }
                    }
                }
            }
        }
    })

    return res.json(
        //@ts-ignore
        trendingPosts.map(t=>({
            ...t.post,
        score: t.score,
        rank: t.rank
        }))
    );
});

router.get("/feed",async(req:Request,res:Response)=>{
    const Prisma = prisma;
    //@ts-ignore
    const userId=req.userId;

    const rawCursorScore=req.query.cursorScore;
    const rawCursorPostId=req.query.cursorPostId;

    const cursorScore = rawCursorScore ? Number(rawCursorScore) : null;
    const cursorPostId = rawCursorPostId ?? null;

    const userTagAffinity=await getUserTagAffinity(Prisma,userId);
    const candidates=await getFeedCandidates(Prisma);
    const PAGE_SIZE=10;

    const ranked = candidates
  // @ts-ignore
    .map(c => ({
      post: c.post,
      score: scorePostForUser(
        { ...c.post, score: c.score },
        userTagAffinity
      )
    }))
    //@ts-ignore
    .sort((a, b) => {
      if(a.score!==b.score){
        return b.score - a.score;
      }
      return b.post.id.localeCompare(a.post.id);
    });

  const filtered = applyCursorFilter(ranked,cursorScore,cursorPostId);
  const page = filtered.slice(0, PAGE_SIZE);

  const lastItem = page[page.length - 1];
  const nextCursor = lastItem
    ? {
        score: lastItem.score,
        postId: lastItem.post.id
      }
    : null;

  return res.status(200).json({
    //@ts-ignore
    items: page.map(p => ({
      id: p.post.id,
      title: p.post.title,
      slug: p.post.slug,
      score: p.score
    })),
    nextCursor
  });
})



export default router;